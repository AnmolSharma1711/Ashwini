from rest_framework import permissions


class IsPortalAuthorized(permissions.BasePermission):
    """
    Custom permission to check if user's role matches the portal they're accessing.
    
    This checks the X-Portal-Source header to determine which frontend
    is making the request, then verifies the user's role is authorized for that portal.
    
    Portal Authorization Rules:
    - ADMIN: Can access BOTH portals
    - DOCTOR: Can ONLY access frontend-unified
    - NURSE/RECEPTION: Can ONLY access frontend-main
    - PATIENT: No portal access (default deny)
    """
    
    message = "Your role is not authorized to access this portal."
    
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.user.role == "ADMIN":
            return True
        portal = request.headers.get("X-Portal-Source")
        if portal == "frontend-main":
            return request.user.role in ("RECEPTION", "NURSE")
        return portal == "frontend-unified" and request.user.role == "DOCTOR"


class IsAdminUser(permissions.BasePermission):
    """
    Permission class that only allows ADMIN role users.
    """
    
    message = "Only administrators can perform this action."
    
    def has_permission(self, request, view):
        return (
            request.user and
            request.user.is_authenticated and
            getattr(request.user, 'role', None) == 'ADMIN'
        )


class IsDoctorOrAdmin(permissions.BasePermission):
    """
    Permission class that allows DOCTOR or ADMIN roles.
    """
    
    message = "Only doctors or administrators can perform this action."
    
    def has_permission(self, request, view):
        return (
            request.user and
            request.user.is_authenticated and
            getattr(request.user, 'role', None) in ['DOCTOR', 'ADMIN']
        )


class IsNurseReceptionOrAdmin(permissions.BasePermission):
    """
    Permission class that allows NURSE, RECEPTION, or ADMIN roles.
    """
    
    message = "Only nurses, reception staff, or administrators can perform this action."
    
    def has_permission(self, request, view):
        return (
            request.user and
            request.user.is_authenticated and
            getattr(request.user, 'role', None) in ['NURSE', 'RECEPTION', 'ADMIN']
        )

class ClinicalAccess(IsPortalAuthorized):
    """Staff may read records. Only reception and nursing staff capture new data."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return IsNurseReceptionOrAdmin().has_permission(request, view)


class PatientAccess(IsPortalAuthorized):
    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if view.action in ("prescription", "prescription_history", "assess_health"):
            return IsDoctorOrAdmin().has_permission(request, view)
        if view.action in ("create", "destroy"):
            return IsNurseReceptionOrAdmin().has_permission(request, view)
        return True


class ReportAccess(ClinicalAccess):
    def has_permission(self, request, view):
        if view.action in ("update", "partial_update", "reanalyze"):
            return (IsPortalAuthorized.has_permission(self, request, view)
                    and IsDoctorOrAdmin().has_permission(request, view))
        if view.action == "destroy":
            return IsAdminUser().has_permission(request, view)
        return super().has_permission(request, view)
