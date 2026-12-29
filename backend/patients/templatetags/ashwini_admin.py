from django import template
from django.contrib import admin
from django.templatetags.static import static
from django.utils.html import format_html

register = template.Library()

SECTIONS = {
    "patients": ("Patients & accounts", "UsersRound"),
    "measurements": ("Vital signs", "HeartPulse"),
    "prescriptions": ("Prescriptions", "Pill"),
    "reports": ("Medical reports", "FileText"),
    "devices": ("Devices & sessions", "Radio"),
    "auth": ("Access management", "ShieldCheck"),
    "token_blacklist": ("Session tokens", "KeyRound"),
}
METRICS = {
    "patients.Patient": ("Patients", "UsersRound"),
    "measurements.Measurement": ("Measurements", "HeartPulse"),
    "reports.Report": ("Reports", "FileText"),
    "devices.Device": ("Devices", "Radio"),
}


@register.simple_tag
def icon(name):
    return format_html(
        '<svg class="ash-icon" aria-hidden="true"><use href="{}#{}"></use></svg>',
        static("ashwini/icons.svg"), name,
    )


@register.filter
def sections(app_list):
    order = list(SECTIONS)
    for app in sorted(app_list, key=lambda a: order.index(a["app_label"]) if a["app_label"] in order else len(order)):
        title, glyph = SECTIONS.get(app["app_label"], (app["name"], "Folder"))
        yield {**app, "title": title, "glyph": glyph}


@register.simple_tag(takes_context=True)
def record_counts(context):
    # Only count models Django exposes for viewing, using the admin's queryset.
    visible = {
        item["model"]._meta.label: item
        for app in context["app_list"]
        for item in app["models"]
        if item["admin_url"]
    }
    cards = []
    for label, (title, glyph) in METRICS.items():
        if label in visible:
            item = visible[label]
            model_admin = admin.site._registry[item["model"]]
            count = model_admin.get_queryset(context["request"]).count()
            cards.append((title, glyph, count, item["admin_url"]))
    return cards
