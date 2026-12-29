from datetime import timedelta
from secrets import compare_digest

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from measurements.serializers import MeasurementSerializer, MeasurementCreateSerializer
from patients.models import Patient
from patients.permissions import ClinicalAccess
from .models import Device, MeasurementSession


class RegisteredMonitor(BasePermission):
    def has_permission(self, request, view):
        expected = settings.DEVICE_TOKENS.get(view.kwargs["device_id"])
        supplied = request.headers.get("X-Device-Token", "")
        return bool(expected) and compare_digest(expected.encode(), supplied.encode())


def active_monitor(device_id):
    device = get_object_or_404(Device.objects.select_for_update(), device_id=device_id, is_active=True)
    device.last_seen = timezone.now()
    device.save(update_fields=["last_seen"])
    return device


def current_sessions(device):
    return device.sessions.filter(created_at__gte=timezone.now() - timedelta(seconds=60))


@api_view(["GET"])
@permission_classes([RegisteredMonitor])
@transaction.atomic
def device_command(request, device_id):
    device = active_monitor(device_id)
    session = current_sessions(device).filter(status="pending").first()
    if not session:
        return Response({"command": "idle"})
    session.status = "in_progress"
    session.save()
    return Response({"command": "measure", "patient_id": session.patient_id, "session_id": session.id})


@api_view(["POST"])
@permission_classes([RegisteredMonitor])
@transaction.atomic
def device_measurements_create(request, device_id):
    device = active_monitor(device_id)
    session = current_sessions(device).filter(status="in_progress").first()
    if (not session or str(session.pk) != str(request.data.get("session_id"))
            or str(session.patient_id) != str(request.data.get("patient_id"))):
        return Response({"error": "No matching active session."}, status=409)
    serializer = MeasurementCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    measurement = serializer.save(patient=session.patient, source="device")
    session.patient.assess_health_status()
    session.status = "completed"
    session.save()
    return Response(MeasurementSerializer(measurement).data, status=201)


@api_view(["POST"])
@permission_classes([ClinicalAccess])
@transaction.atomic
def create_measurement_session(request):
    """
    Create a new measurement session for IoT device.
    
    POST /api/measurement-sessions/
    Body: {
        "patient": <patient_id>,
        "device": <device_id>
    }
    """
    patient_id = request.data.get('patient')
    device_id = request.data.get('device')
    
    if not patient_id or not device_id:
        return Response(
            {"error": "patient and device are required"},
            status=status.HTTP_400_BAD_REQUEST
        )
    
    patient = get_object_or_404(Patient, id=patient_id)
    device = get_object_or_404(Device.objects.select_for_update(), id=device_id, is_active=True)
    if device.device_id not in settings.DEVICE_TOKENS:
        return Response({"error": "Monitor is not configured."}, status=503)
    if current_sessions(device).filter(status__in=["pending", "in_progress"]).exists():
        return Response({"error": "Monitor is busy."}, status=409)
    device.sessions.filter(status__in=["pending", "in_progress"]).update(status="failed")
    
    # Create new measurement session with pending status
    session = MeasurementSession.objects.create(
        patient=patient,
        device=device,
        status='pending'
    )
    
    # Update patient status to checking
    patient.status = 'checking'
    patient.save()
    
    return Response({
        "id": session.id,
        "patient": session.patient.id,
        "device": session.device.id,
        "status": session.status,
        "message": f"Measurement session created. Device will receive measurement instructions."
    }, status=status.HTTP_201_CREATED)
