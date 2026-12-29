"""
URL configuration for ashwini_backend project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/4.2/topics/http/urls/
"""
from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from django.http import JsonResponse
from django.db import connection, DatabaseError

def health_check(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except DatabaseError:
        return JsonResponse({"status": "unavailable"}, status=503)
    return JsonResponse({'status': 'healthy', 'service': 'ashwini-backend'})

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/health/', health_check, name='health_check'),
    path('api/', include('patients.auth_urls')),  # Authentication endpoints
    path('api/', include('patients.urls')),
    path('api/', include('measurements.urls')),
    path('api/', include('devices.urls')),
    path('api/', include('reports.urls')),
    path('api/patient-portal/', include('patients.patient_portal_urls')),  # Patient portal endpoints
]

# Serve media files in development
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
