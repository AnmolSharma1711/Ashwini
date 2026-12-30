from django.db import models
from patients.models import Patient


class Device(models.Model):
    """A provisioned monitor. Only the digest of a random device token is stored."""

    token_digest = models.CharField(max_length=64, blank=True, editable=False)
    device_id = models.CharField(max_length=100, unique=True)
    name = models.CharField(max_length=200, help_text="Friendly name (e.g., 'Kiosk 1')")
    is_active = models.BooleanField(default=True)
    last_seen = models.DateTimeField(blank=True, null=True)
    
    def __str__(self):
        return f"{self.name} ({self.device_id})"


class MeasurementSession(models.Model):
    """A time-limited association between a monitor, a visit and its reading."""

    measurement = models.OneToOneField(
        "measurements.Measurement", on_delete=models.SET_NULL, null=True,
        editable=False, related_name="capture_session",
    )
    # One rolling preview shared by the web workers, cleared at the end of capture.
    preview = models.JSONField(null=True, editable=False)
    failure = models.CharField(max_length=32, blank=True, editable=False)

    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('in_progress', 'In Progress'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]
    
    patient = models.ForeignKey(
        Patient,
        on_delete=models.CASCADE,
        related_name='measurement_sessions'
    )
    device = models.ForeignKey(
        Device,
        on_delete=models.CASCADE,
        related_name='sessions'
    )
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='pending'
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['-created_at']
    
    def __str__(self):
        return f"Session for {self.patient.name} on {self.device.name} - {self.status}"
