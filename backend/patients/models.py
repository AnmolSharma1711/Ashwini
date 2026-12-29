from django.db import models
from django.contrib.auth.models import AbstractUser


class CustomUser(AbstractUser):
    """
    Custom User model with role-based access control.
    
    Roles:
    - ADMIN: Full access to both portals
    - DOCTOR: Access only to frontend-unified (Doctor's portal)
    - NURSE: Access only to frontend-main (Registration/Health Monitoring)
    - RECEPTION: Access only to frontend-main (Registration/Health Monitoring)
    - PATIENT: Limited access (future use)
    """
    
    ROLE_CHOICES = [
        ('ADMIN', 'Admin'),
        ('DOCTOR', 'Doctor'),
        ('NURSE', 'Nurse'),
        ('RECEPTION', 'Reception'),
        ('PATIENT', 'Patient'),
    ]
    
    role = models.CharField(
        max_length=20,
        choices=ROLE_CHOICES,
        default='PATIENT',
        help_text="User's role determines portal access"
    )
    
    class Meta:
        verbose_name = 'User'
        verbose_name_plural = 'Users'
    
    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"
    
    def can_access_main_portal(self):
        """Check if user can access frontend-main (Registration/Nurses portal)"""
        return self.role in ['ADMIN', 'NURSE', 'RECEPTION']
    
    def can_access_unified_portal(self):
        """Check if user can access frontend-unified (Doctor's portal)"""
        return self.role in ['ADMIN', 'DOCTOR']
    
    def can_access_patient_portal(self):
        """Check if user can access frontend-patient (Patient portal)"""
        return self.role == 'PATIENT'


class Patient(models.Model):
    """
    Patient model representing a clinic/hospital patient.
    
    The patient goes through several states during their visit:
    - waiting: Registered and waiting in queue
    - checking: Currently at Health Monitoring Station
    - examined: Vitals recorded, ready for doctor
    - completed: Doctor has finished consultation
    
    If linked to a CustomUser account, the patient can access the patient portal.
    """
    
    STATUS_CHOICES = [
        ('waiting', 'Waiting'),
        ('checking', 'Checking'),
        ('examined', 'Examined'),
        ('completed', 'Completed'),
    ]
    
    GENDER_CHOICES = [
        ('Male', 'Male'),
        ('Female', 'Female'),
        ('Other', 'Other'),
    ]
    
    # Unique Hospital Patient ID (auto-generated)
    patient_id = models.CharField(
        max_length=20,
        unique=True,
        editable=False,
        help_text="Unique hospital ID (e.g., PAT001)"
    )
    
    # Link to user account (optional - for patient portal access)
    user = models.OneToOneField(
        CustomUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='patient_profile',
        help_text="Link to patient's user account for portal access"
    )
    
    # Basic Demographics
    name = models.CharField(max_length=200)
    age = models.IntegerField()
    gender = models.CharField(max_length=10, choices=GENDER_CHOICES)
    phone = models.CharField(max_length=20, blank=True, null=True)
    address = models.TextField(blank=True, null=True)
    
    # Patient Consent & Privacy (HIPAA/Privacy Compliance)
    data_collection_consent = models.BooleanField(
        default=False,
        help_text="Patient consents to collection and storage of personal/health information"
    )
    data_usage_consent = models.BooleanField(
        default=False,
        help_text="Patient consents to medical information being accessed by authorized staff"
    )
    privacy_policy_acknowledged = models.BooleanField(
        default=False,
        help_text="Patient acknowledges reading and understanding privacy policy"
    )
    consent_timestamp = models.DateTimeField(
        blank=True,
        null=True,
        help_text="When patient provided consent"
    )
    consent_version = models.CharField(
        max_length=10,
        default='1.0',
        help_text="Version of privacy policy patient consented to"
    )
    portal_consent_given = models.BooleanField(
        default=False,
        help_text="Whether patient has given consent on first portal login"
    )
    
    # Visit Information
    reason = models.TextField(blank=True, null=True, help_text="Reason for visit")
    visit_time = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='waiting')
    
    # Doctor's Section
    notes = models.TextField(blank=True, null=True, help_text="Doctor's notes")
    next_visit_date = models.DateField(blank=True, null=True)
    
    # Health Status & Prioritization
    HEALTH_STATUS_CHOICES = [
        ('critical', 'Critical'),
        ('mild', 'Mild'),
        ('normal', 'Normal'),
        ('unknown', 'Unknown'),
    ]
    
    health_status = models.CharField(
        max_length=20, 
        choices=HEALTH_STATUS_CHOICES, 
        default='unknown',
        help_text="Auto-calculated based on latest measurements"
    )
    priority_score = models.IntegerField(
        default=0,
        help_text="Higher score = higher priority (0-100)"
    )
    last_assessment_time = models.DateTimeField(blank=True, null=True)
    
    class Meta:
        ordering = ['-priority_score', 'visit_time']
    
    def __str__(self):
        return f"{self.patient_id} - {self.name} ({self.age}, {self.gender})"
    
    def save(self, *args, **kwargs):
        """
        Auto-generate patient_id if not set.
        Format: PAT001, PAT002, etc.
        """
        if not self.patient_id:
            # Get the last patient ID
            last_patient = Patient.objects.all().order_by('-id').first()
            if last_patient and last_patient.patient_id:
                # Extract number from last patient_id (e.g., "PAT001" -> 1)
                try:
                    last_number = int(last_patient.patient_id.replace('PAT', ''))
                    new_number = last_number + 1
                except (ValueError, AttributeError):
                    new_number = 1
            else:
                new_number = 1
            
            # Generate new patient_id with zero-padding
            self.patient_id = f"PAT{new_number:04d}"
        
        super().save(*args, **kwargs)
    
    def assess_health_status(self):
        """
        Auto-assess health status based on latest measurements.
        
        Priority: SpO2 > Heart Rate > Temperature (temperature has lowest importance)
        
        Classification Rules:
        SpO2 (Primary):
        - Critical: <88%
        - Needs Attention: 88-94%
        - Stable: 94-100%
        
        Heart Rate (Primary):
        - Critical: <55 or >105 BPM
        - Needs Attention: 55-65 or 80-105 BPM
        - Stable: 65-80 BPM
        
        Temperature (Low Priority - only extreme values matter):
        - Critical: <33°C or >40°C (only very extreme)
        - Needs Attention: 33-34°C or 39-40°C (moderately extreme)
        - Stable: 34-39°C (wider tolerance)
        """
        from django.utils import timezone
        
        latest = self.measurements.first()  # Already ordered by -timestamp
        
        # Unvalidated optical estimates and surface temperature must not drive triage.
        if not latest or latest.source == "device":
            self.health_status = 'unknown'
            self.priority_score = 0
            self.last_assessment_time = timezone.now()
            self.save()
            return
        
        temp = latest.temperature
        hr = latest.heart_rate
        spo2 = latest.spo2
        
        # Check if we have at least one vital sign to assess
        if temp is None and hr is None and spo2 is None:
            self.health_status = 'unknown'
            self.priority_score = 0
            self.last_assessment_time = timezone.now()
            self.save()
            return
        
        # Track critical and mild conditions separately
        is_critical = False
        is_mild = False
        
        # SpO2 assessment (HIGH PRIORITY)
        if spo2 is not None:
            if spo2 < 88:
                is_critical = True
            elif 88 <= spo2 < 94:
                is_mild = True
        
        # Heart Rate assessment (HIGH PRIORITY)
        if hr is not None:
            if hr < 55 or hr > 105:
                is_critical = True
            elif (55 <= hr < 65) or (85 < hr <= 105):
                is_mild = True
        
        # Temperature assessment (LOW PRIORITY - only extreme values trigger alerts)
        # Wider tolerance: slightly off temperature doesn't affect status
        if temp is not None:
            if temp < 33 or temp > 40:
                # Only very extreme temperatures are critical
                is_critical = True
            elif (33 <= temp < 34) or (39 < temp <= 40):
                # Moderately extreme temperatures need attention
                is_mild = True
            # Temperature 34-39°C is considered acceptable (wider range)
        
        # Determine final status (critical > mild > normal)
        if is_critical:
            self.health_status = 'critical'
            self.priority_score = 100
        elif is_mild:
            self.health_status = 'mild'
            self.priority_score = 50
        else:
            self.health_status = 'normal'
            self.priority_score = 10
        
        self.last_assessment_time = timezone.now()
        self.save()


class VisitHistory(models.Model):
    """
    Archive of patient visit history to track all previous visits.
    When a patient returns, their current visit data is archived here.
    """
    patient = models.ForeignKey(
        Patient,
        on_delete=models.CASCADE,
        related_name='visit_history'
    )
    visit_time = models.DateTimeField()
    reason = models.TextField(blank=True, null=True)
    status = models.CharField(max_length=20)
    health_status = models.CharField(max_length=20)
    notes = models.TextField(blank=True, null=True)
    next_visit_date = models.DateField(blank=True, null=True)
    archived_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ['-visit_time']
        verbose_name = 'Visit History'
        verbose_name_plural = 'Visit Histories'
    
    def __str__(self):
        return f"{self.patient.name} - {self.visit_time.strftime('%Y-%m-%d %H:%M')}"


class ConsentLog(models.Model):
    """
    Audit log for patient consent tracking.
    Records all consent actions for legal and compliance purposes.
    """
    
    ACTION_CHOICES = [
        ('CONSENT_GRANTED', 'Consent Granted'),
        ('CONSENT_UPDATED', 'Consent Updated'),
        ('CONSENT_WITHDRAWN', 'Consent Withdrawn'),
        ('PORTAL_CONSENT_GRANTED', 'Portal Consent Granted'),
    ]
    
    patient = models.ForeignKey(
        Patient,
        on_delete=models.CASCADE,
        related_name='consent_logs'
    )
    action = models.CharField(max_length=30, choices=ACTION_CHOICES)
    timestamp = models.DateTimeField(auto_now_add=True)
    consent_version = models.CharField(max_length=10, default='1.0')
    ip_address = models.GenericIPAddressField(blank=True, null=True)
    user_agent = models.TextField(blank=True, null=True)
    
    # Consent details at the time of action
    data_collection_consent = models.BooleanField(default=False)
    data_usage_consent = models.BooleanField(default=False)
    privacy_policy_acknowledged = models.BooleanField(default=False)
    
    # Additional context
    notes = models.TextField(
        blank=True,
        null=True,
        help_text="Additional notes about consent action"
    )
    
    class Meta:
        ordering = ['-timestamp']
        verbose_name = 'Consent Log'
        verbose_name_plural = 'Consent Logs'
    
    def __str__(self):
        return f"{self.patient.patient_id} - {self.action} - {self.timestamp.strftime('%Y-%m-%d %H:%M')}"
