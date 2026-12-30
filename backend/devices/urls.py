from django.urls import path
from . import views

urlpatterns = [
    # IoT Device Endpoints
    path("devices/<str:device_id>/preview/", views.device_preview, name="device-preview"),
    path('devices/<str:device_id>/command/', views.device_command, name='device-command'),
    path('devices/<str:device_id>/measurements/', views.device_measurements_create, name='device-measurements-create'),
    path('monitors/<int:pk>/', views.monitor_status, name='monitor-status'),
    path('measurement-sessions/<int:pk>/', views.session_detail, name='session-detail'),
    path('measurement-sessions/', views.create_measurement_session, name='create-measurement-session'),
]
