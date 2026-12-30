import hashlib
from datetime import timedelta
from secrets import compare_digest

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from measurements.serializers import MeasurementSerializer, MeasurementCreateSerializer
from patients.models import Patient
from patients.permissions import ClinicalAccess, IsNurseReceptionOrAdmin
from .models import Device, MeasurementSession
from .preview import PreviewSerializer, make_preview


WINDOW = timedelta(seconds=60)
ACTIVE = ("pending", "in_progress")
SENSOR_FAILURES = ("no_contact", "unstable", "sensor_missing", "sensor_error")


def configured(device):
    return bool(device.token_digest or settings.DEVICE_TOKENS.get(device.device_id))


class RegisteredMonitor(BasePermission):
    def has_permission(self, request, view):
        device_id = view.kwargs["device_id"]
        supplied = request.headers.get("X-Device-Token", "")
        if not supplied or not supplied.isascii() or len(supplied) > 512:
            return False
        expected = settings.DEVICE_TOKENS.get(device_id)
        if expected:
            return compare_digest(expected, supplied)
        digest = Device.objects.filter(device_id=device_id, is_active=True).values_list(
            "token_digest", flat=True
        ).first()
        return bool(digest) and compare_digest(digest, hashlib.sha256(supplied.encode()).hexdigest())


def active_monitor(device_id):
    device = get_object_or_404(Device.objects.select_for_update(), device_id=device_id, is_active=True)
    now = timezone.now()
    if not device.last_seen or now - device.last_seen >= timedelta(seconds=5):
        device.last_seen = now
        device.save(update_fields=["last_seen"])
    return device


def current_sessions(device):
    return device.sessions.filter(created_at__gte=timezone.now() - WINDOW)


def fail(session, reason):
    session.status = "failed"
    session.failure = reason
    session.preview = None
    session.save(update_fields=["status", "failure", "preview", "updated_at"])


@api_view(["GET"])
@permission_classes([RegisteredMonitor])
@never_cache
@transaction.atomic
def device_command(request, device_id):
    device = active_monitor(device_id)
    # Also remove abandoned previews when a browser closes during capture.
    device.sessions.filter(preview__isnull=False, created_at__lt=timezone.now()-WINDOW).update(
        preview=None, status="failed", failure="expired")
    session = current_sessions(device).select_for_update().filter(status="pending").first()
    if not session:
        return Response({"command": "idle"})
    session.status = "in_progress"
    session.save(update_fields=["status", "updated_at"])
    remaining = (session.created_at + WINDOW - timezone.now()).total_seconds()
    return Response({"command": "measure", "preview": True, "patient_id": session.patient_id,
                     "session_id": session.id, "remaining_ms": max(0, int(remaining * 1000))})


@api_view(["POST"])
@permission_classes([RegisteredMonitor])
@never_cache
@transaction.atomic
def device_preview(request, device_id):
    values = PreviewSerializer(data=request.data)
    values.is_valid(raise_exception=True)
    data = values.validated_data
    device = active_monitor(device_id)
    session = current_sessions(device).select_for_update().filter(
        pk=data["session_id"], patient_id=data["patient_id"], status="in_progress"
    ).first()
    if not session:
        return Response({"error": "No matching active session."}, status=409)
    if not Patient.objects.filter(pk=session.patient_id, status="checking",
                                  visit_time__lte=session.created_at).exists():
        fail(session, "visit_changed")
        return Response({"error": "Visit changed."}, status=409)
    if session.preview and session.preview["sequence"] >= data["sequence"]:
        return Response({"error": "Outdated preview."}, status=409)
    session.preview = make_preview(data)
    session.save(update_fields=["preview", "updated_at"])
    return Response(status=204)


@api_view(["POST"])
@permission_classes([RegisteredMonitor])
@transaction.atomic
def device_measurements_create(request, device_id):
    device = active_monitor(device_id)
    session = current_sessions(device).select_for_update().filter(status="in_progress").first()
    if (not session or str(session.pk) != str(request.data.get("session_id"))
            or str(session.patient_id) != str(request.data.get("patient_id"))):
        return Response({"error": "No matching active session."}, status=409)
    if "failure" in request.data:
        reason = request.data["failure"]
        if reason not in SENSOR_FAILURES:
            return Response({"error": "Invalid sensor failure."}, status=400)
        fail(session, reason)
        return Response({"status": "failed", "failure": reason})

    patient = Patient.objects.select_for_update().get(pk=session.patient_id)
    if patient.status != "checking" or patient.visit_time > session.created_at:
        fail(session, "visit_changed")
        return Response({"error": "Visit changed."}, status=409)
    serializer = MeasurementCreateSerializer(data=request.data, context={"device": True})
    serializer.is_valid(raise_exception=True)
    measurement = serializer.save(patient=patient, source="device")
    patient.assess_health_status()
    session.measurement = measurement
    session.status = "completed"
    session.preview = None
    session.save(update_fields=["measurement", "status", "preview", "updated_at"])
    return Response(MeasurementSerializer(measurement).data, status=201)


class SessionRequest(serializers.Serializer):
    patient = serializers.IntegerField(min_value=1, max_value=2**63-1)
    device = serializers.IntegerField(min_value=1, max_value=2**63-1)


@api_view(["POST"])
@permission_classes([ClinicalAccess])
@transaction.atomic
def create_measurement_session(request):
    values = SessionRequest(data=request.data)
    values.is_valid(raise_exception=True)
    device = get_object_or_404(Device.objects.select_for_update(),
                               id=values.validated_data["device"], is_active=True)
    if not configured(device):
        return Response({"error": "Monitor is not configured."}, status=503)
    if current_sessions(device).filter(status__in=ACTIVE).exists():
        return Response({"error": "Monitor is busy."}, status=409)
    device.sessions.filter(status__in=ACTIVE).update(status="failed", failure="expired", preview=None)
    patient = get_object_or_404(Patient.objects.select_for_update(), id=values.validated_data["patient"])
    if patient.status == "completed":
        return Response({"error": "Start a new visit before taking a reading."}, status=400)
    if patient.measurement_sessions.filter(status__in=ACTIVE, created_at__gte=timezone.now()-WINDOW).exists():
        return Response({"error": "Patient already has an active capture."}, status=409)
    session = MeasurementSession.objects.create(patient=patient, device=device)
    patient.status = "checking"
    patient.save(update_fields=["status"])
    return Response({"id": session.pk, "patient": patient.pk, "device": device.pk,
                     "status": session.status}, status=201)


@api_view(["GET"])
@permission_classes([ClinicalAccess, IsNurseReceptionOrAdmin])
@never_cache
def monitor_status(request, pk):
    device = get_object_or_404(Device, pk=pk, is_active=True)
    return Response({"name": device.name, "configured": configured(device),
                     "online": bool(device.last_seen and
                                    timezone.now()-device.last_seen < timedelta(seconds=20))})


@api_view(["GET", "POST"])
@permission_classes([ClinicalAccess, IsNurseReceptionOrAdmin])
@never_cache
@transaction.atomic
def session_detail(request, pk):
    session = get_object_or_404(MeasurementSession.objects.select_for_update(), pk=pk)
    if session.status in ACTIVE:
        if timezone.now() - session.created_at >= WINDOW:
            fail(session, "expired")
        elif not Patient.objects.filter(pk=session.patient_id, status="checking",
                                        visit_time__lte=session.created_at).exists():
            fail(session, "visit_changed")
        elif request.method == "POST":
            if request.data.get("action") != "cancel":
                return Response({"error": "Expected cancel."}, status=400)
            fail(session, "cancelled")
    preview = None
    if session.status == "in_progress" and session.preview:
        age = max(0, int((timezone.now()-session.updated_at).total_seconds() * 1000))
        if age < 6000:
            preview = {**session.preview, "age_ms": age}
    return Response({
        "id": session.pk, "patient": session.patient_id, "status": session.status,
        "preview": preview,
        "failure": session.failure,
        "measurement": MeasurementSerializer(session.measurement).data if session.measurement_id else None,
    })
