"""Keep reports private. Only authorized API responses include a short-lived URL."""
import time
from pathlib import PurePosixPath
from uuid import uuid4

import cloudinary.uploader
import cloudinary.utils
import requests
from django.core.files.base import ContentFile
from django.core.files.storage import Storage


class ReportCloudinaryStorage(Storage):
    def get_available_name(self, name, max_length=None):
        path = PurePosixPath(name)
        return str(path.with_name(uuid4().hex + path.suffix.lower()))

    def _save(self, name, content):
        result = cloudinary.uploader.upload(
            content, public_id=name, resource_type="raw", type="authenticated",
            overwrite=False,
        )
        return result["public_id"]

    def url(self, name):
        return cloudinary.utils.private_download_url(
            name, None, resource_type="raw", type="authenticated", attachment=True,
            expires_at=int(time.time()) + 300,
        )

    def _open(self, name, mode="rb"):
        response = requests.get(self.url(name), timeout=30)
        response.raise_for_status()
        return ContentFile(response.content, name=name)

    def delete(self, name):
        cloudinary.uploader.destroy(name, resource_type="raw", type="authenticated")
