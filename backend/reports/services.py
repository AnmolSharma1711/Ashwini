import os
import logging
import json
import re
from azure.core.credentials import AzureKeyCredential
from azure.ai.documentintelligence import DocumentIntelligenceClient
from azure.ai.documentintelligence.models import AnalyzeDocumentRequest, AnalyzeResult

# Import OpenAI at module level to avoid timeout during request
try:
    from openai import AzureOpenAI
    OPENAI_AVAILABLE = True
except ImportError:
    OPENAI_AVAILABLE = False
    AzureOpenAI = None

logger = logging.getLogger(__name__)


class AzureDocumentIntelligenceService:
    """
    Service class for interacting with Azure Document Intelligence API.
    
    This service handles:
    1. OCR (Optical Character Recognition) to extract text from images
    2. Key phrase extraction to identify important medical terms
    3. Document analysis with confidence scores
    """
    
    def __init__(self):
        """Initialize the Azure Document Intelligence client"""
        self.endpoint = os.environ.get('AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT')
        self.api_key = os.environ.get('AZURE_DOCUMENT_INTELLIGENCE_KEY')
        
        if not self.endpoint or not self.api_key:
            logger.warning("Azure Document Intelligence credentials not configured")
            self.client = None
        else:
            try:
                credential = AzureKeyCredential(self.api_key)
                self.client = DocumentIntelligenceClient(
                    endpoint=self.endpoint,
                    credential=credential
                )
            except Exception as e:
                logger.error(f"Failed to initialize Azure Document Intelligence client: {str(e)}")
                self.client = None
    
    def is_configured(self):
        """Check if the service is properly configured"""
        return self.client is not None
    
    def analyze_document_from_bytes(self, file_data):
        """
        Analyze a document directly from bytes data.
        
        Args:
            file_data: Raw bytes of the file
            
        Returns:
            dict: Analysis results containing:
                - extracted_text: Full text extracted from the document
                - key_phrases: List of important phrases
                - confidence_score: Overall confidence of the analysis
        """
        if not self.is_configured():
            raise Exception("Azure Document Intelligence service is not configured. Please set AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT and AZURE_DOCUMENT_INTELLIGENCE_KEY environment variables.")
        
        try:
            logger.info("=== STARTING DOCUMENT ANALYSIS ===")
            # Use the read model for general document analysis
            poller = self.client.begin_analyze_document(
                "prebuilt-read",  # Using prebuilt read model for OCR
                body=file_data,
                content_type="application/octet-stream"
            )
            
            # Wait for the analysis to complete
            result = poller.result()
            
            # Extract raw OCR text
            raw_ocr_text = ""
            if result.content:
                raw_ocr_text = result.content
            
            logger.info(f"OCR extracted {len(raw_ocr_text)} characters")
            
            # Generate readable summary using OpenAI (or use raw OCR as fallback)
            extracted_text = self._generate_readable_summary(raw_ocr_text)
            
            # Extract key phrases using OpenAI
            key_phrases = self._extract_key_phrases(raw_ocr_text)
            
            # Calculate average confidence score
            confidence_score = self._calculate_confidence(result)
            
            logger.info(f"=== ANALYSIS COMPLETE: {len(key_phrases)} key phrases, confidence {confidence_score} ===")
            
            return {
                'success': True,
                'extracted_text': extracted_text,  # Now contains OpenAI-formatted summary
                'key_phrases': key_phrases,
                'confidence_score': confidence_score,
                'page_count': len(result.pages) if result.pages else 0
            }
            
        except Exception as e:
            logger.error(f"Error analyzing document from bytes: {str(e)}")
            return {
                'success': False,
                'error': str(e),
                'extracted_text': None,
                'key_phrases': [],
                'confidence_score': None
            }
    
    def analyze_document(self, file_url):
        """
        Analyze a document from URL using Azure Document Intelligence.
        
        Args:
            file_url: URL of the file (can be Cloudinary URL or local URL)
            
        Returns:
            dict: Analysis results containing:
                - extracted_text: Full text extracted from the document
                - key_phrases: List of important phrases
                - confidence_score: Overall confidence of the analysis
        """
        if not self.is_configured():
            raise Exception("Azure Document Intelligence service is not configured. Please set AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT and AZURE_DOCUMENT_INTELLIGENCE_KEY environment variables.")
        
        try:
            # If it's a relative URL (local development), need to handle differently
            # For production with Cloudinary, it will be an absolute HTTPS URL
            import requests
            from io import BytesIO
            
            if file_url.startswith('http://') or file_url.startswith('https://'):
                # Remote URL (Cloudinary) - download and analyze
                response = requests.get(file_url)
                response.raise_for_status()
                file_data = response.content
            else:
                # Local file path - read directly (development mode)
                with open(file_url, "rb") as f:
                    file_data = f.read()
            
            # Use the read model for general document analysis
            # This model extracts text, layout, and structure
            poller = self.client.begin_analyze_document(
                "prebuilt-read",  # Using prebuilt read model for OCR
                body=file_data,
                content_type="application/octet-stream"
            )
            
            # Wait for the analysis to complete
            result = poller.result()
            
            # Extract text content
            raw_ocr_text = ""
            if result.content:
                raw_ocr_text = result.content
            
            # Generate readable summary using OpenAI (or use raw OCR as fallback)
            extracted_text = self._generate_readable_summary(raw_ocr_text)
            
            # Extract key phrases using OpenAI
            key_phrases = self._extract_key_phrases(raw_ocr_text)
            
            # Calculate average confidence score
            confidence_score = self._calculate_confidence(result)
            
            return {
                'success': True,
                'extracted_text': extracted_text,  # Now contains OpenAI-formatted summary
                'key_phrases': key_phrases,
                'confidence_score': confidence_score,
                'page_count': len(result.pages) if result.pages else 0
            }
            
        except Exception as e:
            logger.error(f"Error analyzing document: {str(e)}")
            return {
                'success': False,
                'error': str(e),
                'extracted_text': None,
                'key_phrases': [],
                'confidence_score': None
            }
    
    def _generate_readable_summary(self, raw_ocr_text):
        """
        Generate a clean, readable summary of the medical report using Azure OpenAI.
        Falls back to raw OCR text if OpenAI is not configured.
        """
        if not raw_ocr_text:
            return ""
        
        openai_endpoint = os.environ.get('AZURE_OPENAI_ENDPOINT')
        openai_key = os.environ.get('AZURE_OPENAI_API_KEY')
        openai_deployment = os.environ.get('AZURE_OPENAI_DEPLOYMENT_NAME', 'gpt-5-mini')
        
        logger.info(f"OpenAI Summary - Endpoint configured: {bool(openai_endpoint)}, Key configured: {bool(openai_key)}, Library available: {OPENAI_AVAILABLE}, Deployment: {openai_deployment}")
        
        if not openai_endpoint or not openai_key or not OPENAI_AVAILABLE:
            logger.warning(f"Azure OpenAI not configured - Endpoint: {bool(openai_endpoint)}, Key: {bool(openai_key)}, Available: {OPENAI_AVAILABLE}")
            return raw_ocr_text
        
        try:
            logger.info(f"Calling Azure OpenAI for summary generation with deployment: {openai_deployment}")
            client = AzureOpenAI(
                api_key=openai_key,
                api_version="2024-02-15-preview",
                azure_endpoint=openai_endpoint
            )
            
            prompt = f"""You are given raw OCR text from a medical report.

Task:
1. Correct obvious OCR issues (spacing, broken words, duplicated symbols) without inventing facts.
2. Convert the report into STRICT JSON only (no markdown, no extra text).

Return JSON with this schema:
{{
    "hospital": ["string"],
  "patient_details": ["string"],
    "history": ["string"],
    "examination_findings": ["string"],
    "investigations": ["string"],
    "diagnosis": ["string"],
    "treatment_given": ["string"],
  "recommendations": ["string"],
    "doctor_details": ["string"],
    "report_type": "string",
    "clinical_findings": ["string"],
    "measurements": [
        {{
            "name": "string",
            "value": "string",
            "reference_range": "string",
            "status": "string"
        }}
    ],
    "impression": ["string"],
  "notes": "string"
}}

Rules:
- If data is missing, use empty strings or empty arrays.
- Keep each item concise and factual.
- Never return a paragraph blob.

Raw OCR Text:
{raw_ocr_text[:4500]}"""
            
            response = client.chat.completions.create(
                model=openai_deployment,
                messages=[
                    {"role": "system", "content": "You are a medical document assistant that formats and cleans medical report text for healthcare professionals."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.3,
                max_tokens=1800
            )
            
            raw_model_output = response.choices[0].message.content.strip()
            parsed_summary = self._try_parse_json_object(raw_model_output)

            if parsed_summary:
                formatted_text = self._render_structured_summary(parsed_summary)
            else:
                logger.warning("Summary response was not valid JSON; applying structural fallback formatting")
                formatted_text = self._structure_plain_summary(raw_model_output)

            logger.info(f"✅ Successfully generated readable summary using Azure OpenAI (length: {len(formatted_text)} chars)")
            return formatted_text
            
        except Exception as e:
            logger.error(f"❌ Error generating readable summary with OpenAI: {str(e)}", exc_info=True)
            return self._structure_plain_summary(raw_ocr_text)

    def _try_parse_json_object(self, raw_text):
        """Try parsing model output as JSON object, including fenced JSON payloads."""
        if not raw_text:
            return None

        candidate = raw_text.strip()

        try:
            parsed = json.loads(candidate)
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            pass

        # Handle common fenced output: ```json ... ```
        fenced_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", candidate, flags=re.DOTALL)
        if fenced_match:
            try:
                parsed = json.loads(fenced_match.group(1))
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None

        # Handle responses with extra leading/trailing text around a JSON object
        json_like_match = re.search(r"(\{[\s\S]*\})", candidate)
        if json_like_match:
            try:
                parsed = json.loads(json_like_match.group(1))
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None

        return None

    def _render_structured_summary(self, summary_obj):
        """Render normalized summary JSON into readable, consistently structured text."""
        report_type = (summary_obj.get("report_type") or "Medical Report").strip()
        hospital = summary_obj.get("hospital") or []
        patient_details = summary_obj.get("patient_details") or []
        history = summary_obj.get("history") or []
        examination_findings = summary_obj.get("examination_findings") or []
        investigations = summary_obj.get("investigations") or []
        diagnosis = summary_obj.get("diagnosis") or []
        treatment_given = summary_obj.get("treatment_given") or []
        clinical_findings = summary_obj.get("clinical_findings") or []
        measurements = summary_obj.get("measurements") or []
        impression = summary_obj.get("impression") or []
        recommendations = summary_obj.get("recommendations") or []
        doctor_details = summary_obj.get("doctor_details") or []
        notes = (summary_obj.get("notes") or "").strip()

        def normalize_list(values):
            cleaned = []
            for item in values:
                if isinstance(item, str):
                    text = " ".join(item.split()).strip(" -")
                    if text:
                        cleaned.append(text)
            return cleaned

        hospital = normalize_list(hospital)
        patient_details = normalize_list(patient_details)
        history = normalize_list(history)
        examination_findings = normalize_list(examination_findings)
        investigations = normalize_list(investigations)
        diagnosis = normalize_list(diagnosis)
        treatment_given = normalize_list(treatment_given)
        clinical_findings = normalize_list(clinical_findings)
        impression = normalize_list(impression)
        recommendations = normalize_list(recommendations)
        doctor_details = normalize_list(doctor_details)

        if not examination_findings and clinical_findings:
            examination_findings = clinical_findings
        if not diagnosis and impression:
            diagnosis = impression

        lines = [
            "MEDICAL REPORT SUMMARY",
            "",
            "HOSPITAL",
        ]

        if hospital:
            lines.extend([f"- {item}" for item in hospital])
        else:
            lines.append(f"- Report Type: {report_type}")

        lines.extend([
            "",
            "PATIENT DETAILS",
        ])

        if patient_details:
            lines.extend([f"- {item}" for item in patient_details])
        else:
            lines.append("- Not available")

        lines.extend(["", "HISTORY"])
        if history:
            lines.extend([f"- {item}" for item in history])
        else:
            lines.append("- Not available")

        lines.extend(["", "EXAMINATION FINDINGS"])
        if examination_findings:
            lines.extend([f"- {item}" for item in examination_findings])
        else:
            lines.append("- Not available")

        lines.extend(["", "INVESTIGATIONS"])
        if investigations:
            lines.extend([f"- {item}" for item in investigations])
        else:
            lines.append("- Not available")

        lines.extend(["", "DIAGNOSIS"])
        if diagnosis:
            lines.extend([f"- {item}" for item in diagnosis])
        else:
            lines.append("- Not available")

        lines.extend(["", "TREATMENT GIVEN"])
        if treatment_given:
            lines.extend([f"- {item}" for item in treatment_given])
        else:
            lines.append("- Not available")

        lines.extend(["", "MEASUREMENTS"])
        rendered_measurements = []
        for item in measurements:
            if not isinstance(item, dict):
                continue
            name = " ".join(str(item.get("name") or "").split())
            value = " ".join(str(item.get("value") or "").split())
            reference_range = " ".join(str(item.get("reference_range") or "").split())
            status = " ".join(str(item.get("status") or "").split())

            if not name and not value and not reference_range and not status:
                continue

            parts = []
            if value:
                parts.append(value)
            if reference_range:
                parts.append(f"Ref: {reference_range}")
            if status:
                parts.append(f"Status: {status}")

            if parts:
                rendered_measurements.append(f"- {name or 'Measurement'}: {' | '.join(parts)}")
            else:
                rendered_measurements.append(f"- {name or 'Measurement'}")

        if rendered_measurements:
            lines.extend(rendered_measurements)
        else:
            lines.append("- Not available")

        lines.extend(["", "RECOMMENDATIONS"])
        if recommendations:
            lines.extend([f"- {item}" for item in recommendations])
        else:
            lines.append("- Not available")

        lines.extend(["", "DOCTOR DETAILS"])
        if doctor_details:
            lines.extend([f"- {item}" for item in doctor_details])
        else:
            lines.append("- Not available")

        lines.extend(["", "ADDITIONAL NOTES"])
        lines.append(f"- {notes}" if notes else "- None")

        return "\n".join(lines).strip()

    def _structure_plain_summary(self, text):
        """Fallback formatter that guarantees multi-line structured output."""
        if not text:
            return ""

        parsed = self._parse_medical_sections_from_text(text)
        if parsed:
            return self._render_structured_summary(parsed)

        compact_text = re.sub(r"\s+", " ", text).strip()
        if not compact_text:
            return ""

        # If already structured with multiple lines and bullets/headings, preserve it.
        line_count = len([line for line in text.splitlines() if line.strip()])
        has_bullets = bool(re.search(r"(^|\n)\s*[-*]\s+", text))
        has_headings = bool(re.search(r"(^|\n)[A-Z][A-Za-z\s]{3,}:?\s*(\n|$)", text))
        if line_count >= 6 and (has_bullets or has_headings):
            return text.strip()

        # Convert paragraph-like output into readable bullets.
        sentences = [s.strip(" .") for s in re.split(r"(?<=[.!?])\s+", compact_text) if s.strip()]
        if not sentences:
            sentences = [compact_text]

        findings = sentences[:10]

        lines = [
            "MEDICAL REPORT SUMMARY",
            "",
            "HISTORY / FINDINGS",
        ]
        lines.extend([f"- {item}" for item in findings])
        lines.extend([
            "",
            "RECOMMENDATIONS",
            "- Clinical correlation is advised.",
            "- Review original report image for verification.",
        ])

        return "\n".join(lines).strip()

    def _parse_medical_sections_from_text(self, text):
        """Extract common medical-report sections from plain OCR/model text."""
        if not text:
            return None

        normalized = text.replace("\r", "")

        def get_field(pattern):
            match = re.search(pattern, normalized, flags=re.IGNORECASE)
            return " ".join(match.group(1).split()).strip() if match else ""

        section_names = [
            "History", "Examination Findings", "Investigations",
            "Diagnosis", "Treatment Given", "Recommendations"
        ]

        def get_section(name):
            stop_pattern = "|".join([re.escape(item) for item in section_names + ["Sincerely", "Doctor", "MDCN"] if item != name])
            pattern = rf"{re.escape(name)}\s*:\s*(.*?)(?=\n\s*(?:{stop_pattern})\s*:|$)"
            match = re.search(pattern, normalized, flags=re.IGNORECASE | re.DOTALL)
            if not match:
                return []
            block = " ".join(match.group(1).split())
            if not block:
                return []
            parts = [item.strip(" -") for item in re.split(r"(?<=[.!?])\s+", block) if item.strip()]
            return parts or [block]

        patient_name = get_field(r"Patient\s*Name\s*:\s*([^\n]+)")
        dob = get_field(r"Date\s*of\s*Birth\s*:\s*([^\n]+)")
        hospital_id = get_field(r"Hospital\s*ID\s*:\s*([^\n]+)")

        patient_details = []
        if patient_name:
            patient_details.append(f"Name: {patient_name}")
        if dob:
            patient_details.append(f"Date of Birth: {dob}")
        if hospital_id:
            patient_details.append(f"Hospital ID: {hospital_id}")

        doctor_details = []
        doctor_line = get_field(r"(Dr\.?\s*[^\n]+)")
        if doctor_line:
            doctor_details.append(doctor_line)
        mdcn = get_field(r"MDCN\s*No\s*:\s*([^\n]+)")
        if mdcn:
            doctor_details.append(f"MDCN No: {mdcn}")

        extracted = {
            "hospital": [],
            "patient_details": patient_details,
            "history": get_section("History"),
            "examination_findings": get_section("Examination Findings"),
            "investigations": get_section("Investigations"),
            "diagnosis": get_section("Diagnosis"),
            "treatment_given": get_section("Treatment Given"),
            "recommendations": get_section("Recommendations"),
            "doctor_details": doctor_details,
            "notes": ""
        }

        has_data = any([
            extracted["patient_details"], extracted["history"], extracted["examination_findings"],
            extracted["investigations"], extracted["diagnosis"], extracted["treatment_given"],
            extracted["recommendations"], extracted["doctor_details"]
        ])
        return extracted if has_data else None
    
    def _extract_key_phrases(self, text):
        """
        Extract key medical phrases from text using Azure OpenAI.
        Falls back to keyword matching if OpenAI is not configured.
        """
        if not text:
            return []
        
        # Try Azure OpenAI first for intelligent extraction
        openai_phrases = self._extract_key_phrases_with_openai(text)
        if openai_phrases:
            return openai_phrases
        
        # Fallback to simple keyword matching
        return self._extract_key_phrases_simple(text)
    
    def _extract_key_phrases_with_openai(self, text):
        """
        Use Azure OpenAI to extract and format medical key phrases intelligently.
        """
        openai_endpoint = os.environ.get('AZURE_OPENAI_ENDPOINT')
        openai_key = os.environ.get('AZURE_OPENAI_API_KEY')
        openai_deployment = os.environ.get('AZURE_OPENAI_DEPLOYMENT_NAME', 'gpt-5-mini')
        
        logger.info(f"OpenAI KeyPhrases - Endpoint configured: {bool(openai_endpoint)}, Key configured: {bool(openai_key)}, Library available: {OPENAI_AVAILABLE}")
        
        if not openai_endpoint or not openai_key or not OPENAI_AVAILABLE:
            logger.warning(f"Azure OpenAI not configured for key phrases - Endpoint: {bool(openai_endpoint)}, Key: {bool(openai_key)}, Available: {OPENAI_AVAILABLE}")
            return None
        
        try:
            logger.info(f"Calling Azure OpenAI for key phrase extraction with deployment: {openai_deployment}")
            client = AzureOpenAI(
                api_key=openai_key,
                api_version="2024-02-15-preview",
                azure_endpoint=openai_endpoint
            )
            
            prompt = f"""Analyze this medical report text and extract 5-10 key medical findings in clear, understandable format.
Format each finding as a short phrase (3-7 words).
Focus on: diagnoses, test results, measurements, conditions, medications, and recommendations.

Medical Report Text:
{text[:2000]}

Return ONLY a JSON array of strings, like: ["Finding 1", "Finding 2", "Finding 3"]"""
            
            response = client.chat.completions.create(
                model=openai_deployment,
                messages=[
                    {"role": "system", "content": "You are a medical assistant that extracts key findings from medical reports."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.3,
                max_tokens=500
            )
            
            result_text = response.choices[0].message.content.strip()
            
            # Parse JSON response
            key_phrases = json.loads(result_text)
            
            if isinstance(key_phrases, list):
                logger.info(f"✅ Extracted {len(key_phrases)} key phrases using Azure OpenAI")
                return key_phrases[:10]  # Limit to 10
            else:
                logger.warning(f"OpenAI returned non-list response: {type(key_phrases)}")
            
        except Exception as e:
            logger.error(f"❌ Error using Azure OpenAI for key phrase extraction: {str(e)}", exc_info=True)
        
        return None
    
    def _extract_key_phrases_simple(self, text):
        """
        Simple keyword-based extraction as fallback.
        """
        if not text:
            return []
        
        # Common medical keywords to look for
        medical_keywords = [
            'blood pressure', 'heart rate', 'temperature', 'oxygen',
            'glucose', 'cholesterol', 'hemoglobin', 'diagnosis',
            'prescription', 'medication', 'treatment', 'test results',
            'x-ray', 'mri', 'ct scan', 'ultrasound', 'ecg', 'ekg',
            'diabetes', 'hypertension', 'fever', 'infection',
            'normal', 'abnormal', 'elevated', 'low', 'high'
        ]
        
        key_phrases = []
        text_lower = text.lower()
        
        # Split text into sentences
        sentences = text.replace('\n', ' ').split('.')
        
        for sentence in sentences:
            sentence = sentence.strip()
            if not sentence:
                continue
                
            # Check if sentence contains medical keywords
            for keyword in medical_keywords:
                if keyword in sentence.lower():
                    # Extract the relevant phrase (up to 100 characters)
                    phrase = sentence[:100].strip()
                    if phrase and phrase not in key_phrases:
                        key_phrases.append(phrase)
                    break
        
        # Limit to top 10 most relevant phrases
        return key_phrases[:10]
    
    def _calculate_confidence(self, result):
        """
        Calculate average confidence score from analysis result.
        """
        if not result or not result.pages:
            return None
        
        total_confidence = 0
        count = 0
        
        # Calculate average confidence from words
        for page in result.pages:
            if page.words:
                for word in page.words:
                    if hasattr(word, 'confidence') and word.confidence is not None:
                        total_confidence += word.confidence
                        count += 1
        
        if count > 0:
            return round(total_confidence / count, 2)
        
        return None


# Singleton instance
_service_instance = None

def get_document_intelligence_service():
    """Get or create the Azure Document Intelligence service instance"""
    global _service_instance
    if _service_instance is None:
        _service_instance = AzureDocumentIntelligenceService()
    return _service_instance
