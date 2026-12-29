import hashlib

from django import forms
from django.conf import settings
from django.core.validators import RegexValidator
from django.contrib import admin
from .models import Device, MeasurementSession


class MonitorForm(forms.ModelForm):
    new_token = forms.CharField(
        required=False, min_length=32, max_length=128, strip=False,
        widget=forms.PasswordInput(attrs={"autocomplete": "new-password"}),
        validators=[RegexValidator(r"\A[A-Za-z0-9_-]+\Z", "Use a random URL-safe token.")],
        help_text="Use a unique, randomly generated token. Leave blank to keep the current token.",
    )

    class Meta:
        model = Device
        fields = ["device_id", "name", "is_active"]

    def clean(self):
        values = super().clean()
        if values.get("new_token") and values.get("device_id") in settings.DEVICE_TOKENS:
            self.add_error("new_token", "This monitor uses an environment-managed token.")
        return values

    def save(self, commit=True):
        token = self.cleaned_data.get("new_token")
        if token:
            self.instance.token_digest = hashlib.sha256(token.encode()).hexdigest()
        return super().save(commit=commit)


@admin.register(Device)
class DeviceAdmin(admin.ModelAdmin):
    form = MonitorForm
    readonly_fields = ["last_seen"]

    list_display = ['device_id', 'name', 'is_active', 'last_seen']
    list_filter = ['is_active']
    search_fields = ['device_id', 'name']
    ordering = ['name']


@admin.register(MeasurementSession)
class MeasurementSessionAdmin(admin.ModelAdmin):
    list_display = ['id', 'patient', 'device', 'status', 'created_at', 'updated_at']
    list_filter = ['status', 'created_at']
    search_fields = ['patient__name', 'device__name']
    ordering = ['-created_at']
    
    readonly_fields = ['created_at', 'updated_at', 'measurement', 'failure']
