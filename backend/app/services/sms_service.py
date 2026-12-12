from dataclasses import dataclass
import logging

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SmsDeliveryResult:
    delivered: bool
    status: str  # NOT_CONFIGURED | CONSENT_REQUIRED | DELIVERED | FAILED
    detail: str


def send_irrigation_sms_if_configured(
    mobile_number: str,
    message: str,
    farmer_consented: bool = False,
) -> SmsDeliveryResult:
    """
    Send an irrigation alert via an external SMS provider ONLY when:
      1. SMS provider credentials are configured in backend environment variables.
      2. The farmer has explicitly consented to SMS alerts.
      3. The SMS provider returns a confirmed HTTP 2xx delivery response.

    Never claims SMS delivery without provider confirmation.
    """
    settings = get_settings()
    if not settings.has_sms_provider:
        return SmsDeliveryResult(
            delivered=False,
            status="NOT_CONFIGURED",
            detail="SMS gateway is not configured; alert is delivered in-app.",
        )

    if not farmer_consented:
        return SmsDeliveryResult(
            delivered=False,
            status="CONSENT_REQUIRED",
            detail="Farmer SMS consent not granted; alert is delivered in-app.",
        )

    clean_mobile = (mobile_number or "").strip()
    if not clean_mobile:
        return SmsDeliveryResult(
            delivered=False,
            status="FAILED",
            detail="Farmer mobile number is missing; SMS not sent.",
        )

    try:
        response = httpx.post(
            settings.sms_provider_url,
            headers={
                "Authorization": f"Bearer {settings.sms_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "to": clean_mobile,
                "from": settings.sms_sender_id,
                "body": message[:320],
            },
            timeout=10.0,
        )
        response.raise_for_status()
        return SmsDeliveryResult(
            delivered=True,
            status="DELIVERED",
            detail=f"SMS confirmed by provider (HTTP {response.status_code}).",
        )
    except Exception as exc:
        logger.warning("SMS delivery failed: %s", exc)
        return SmsDeliveryResult(
            delivered=False,
            status="FAILED",
            detail=f"SMS provider request failed ({exc.__class__.__name__}); alert remains available in-app.",
        )
