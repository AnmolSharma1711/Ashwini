import math

from rest_framework import serializers
from .models import Measurement


class MeasurementSerializer(serializers.ModelSerializer):
    """
    Serializer for Measurement model.
    
    IoT Integration Point:
    This serializer is used for both manual entry and device-captured measurements.
    The 'source' field is automatically set based on the endpoint used.
    """
    
    class Meta:
        model = Measurement
        fields = [
            'id', 'patient', 'timestamp',
            'blood_pressure', 'temperature', 'spo2', 'heart_rate',
            'source'
        ]
        read_only_fields = ['id', 'timestamp', 'patient']


class MeasurementCreateSerializer(serializers.ModelSerializer):
    """
    Serializer for creating measurements.
    Excludes patient (set by view).
    Only an authenticated monitor can submit a device capture.
    """
    
    class Meta:
        model = Measurement
        fields = ['blood_pressure', 'temperature', 'spo2', 'heart_rate', 'source']
        read_only_fields = ['source']

    def validate(self, attrs):
        pulse = attrs.get("heart_rate")
        oxygen = attrs.get("spo2")
        temperature = attrs.get("temperature")
        if self.context.get("device"):
            if attrs.get("blood_pressure"):
                raise serializers.ValidationError("This monitor does not measure blood pressure.")
            if pulse is None or oxygen is None:
                raise serializers.ValidationError("A device capture requires both pulse and oxygen.")
        if not attrs.get("blood_pressure") and pulse is None and oxygen is None and temperature is None:
            raise serializers.ValidationError("Enter at least one measurement.")
        if pulse is not None and (not math.isfinite(pulse) or pulse <= 0):
            raise serializers.ValidationError({"heart_rate": "A positive pulse is required."})
        if oxygen is not None and not 0 < oxygen <= 100:
            raise serializers.ValidationError({"spo2": "Saturation must be greater than 0 and at most 100%."})
        if temperature is not None and not -40 < temperature < 125:
            raise serializers.ValidationError({"temperature": "Invalid temperature reading."})
        return attrs
