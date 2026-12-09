# Privacy and legal

How CareerSync limits what personal data reaches the LLM, how consent works, and which hiring criteria it refuses. Decisions: [docs/DECISIONS.md](../DECISIONS.md); technical details: [PROJECT_DOCUMENTATION.md](../../PROJECT_DOCUMENTATION.md).

## What the LLM sees (masking, D39)

The uploaded PDF is turned into text and masked once, at upload; only the masked text is stored and used afterwards, for the LLM and for the evidence quotes recruiters see. The PDF itself is not stored.

Before any text reaches the LLM, the CV is masked: email, phone, URLs, 주민번호 (resident registration number), birth date and address by pattern, and, on a best-effort basis, names: the seeker's own name (the account name and its spellings such as romanized or without diacritics, labeled name lines such as 성명/Name (full name), and a name at the top of the CV) and names on labeled lines such as 추천인/담당자/Reference (referee/contact person). Other people's names without such a label, school and company names, and a name mentioned only by its given name are not masked.

What can still reach the LLM, and is tracked: unlabeled names of other people and unusual spellings (PROJECT_DOCUMENTATION.md issue 33), gender, age or military-service wording that `clean_cv` does not recognize (D115: every model input is built from `clean_cv`, while the stored masked text keeps these lines), and company-written text such as a recruiter's own contact details in a JD (issue 40). Name masking applies to CVs uploaded after D39; CVs stored before keep their masked text.

## Consent (D17)

- Registration needs consent to personal data processing and to AI analysis. AI consent is required to upload a CV and to apply.
- Job recommendation uses a CV for jobs the seeker did not apply to, so it needs consent to the current consent text (D16); a user who consented to an older text consents again on the consent screen.
- A seeker can withdraw AI consent at any time: every new AI use of their data stops (CV analysis, applying, recommendation, a company's 다시 분석 (re-analyze)), and they leave the talent pool. A practice interview in progress ends at once (D81): the Interview Agent makes no further model call, and what was said after that is not processed. Stored CVs, evaluations, applications and interview transcripts stay, and a run queued before the withdrawal finishes.
- Appearing in talent recommendation needs a separate opt-in. Companies see an anonymous profile only, and contact details only after the seeker accepts an offer (D3, D19, D20).

The AI never decides: it gives scores and evidence, and every status change (서류 검토 (reviewing), 면접 예정 (interview), 합격 (passed), 불합격 (rejected) …) is a recruiter's click.

## Showing where AI is used

Every screen marks AI in one AI colour (the deep emerald `--ds-ai*` tokens) that is used for nothing else ([DESIGN.md](../../DESIGN.md#ai-markers-componentscommonaitsx)), as part of being transparent about AI use (open question Q29 in [docs/DECISIONS.md](../DECISIONS.md#3-open-questions)):

- a small "AI" pill (`AiMark`) leads buttons that start AI work, AI tab headers and the Fit scores;
- every AI result shows the AI notice ("AI analysis is for reference only. The company makes the final hiring decision.", translated in the Korean and Vietnamese UI, D99) with the AI pill;
- AI-made content (the analysed CV, the CV self-check, skill gaps, roadmap, interview questions, match scores, an applicant's evaluation, the JD draft, criteria suggestions) sits in a box labelled "AI analysis" or "AI generated" (`AiBox`), apart from what people typed;
- work in progress (for example "Analyzing") shows the AI pill with a progress notice (`AiBusy`);
- the AI never changes an application's status: only a recruiter does ([AI rule 5](../../PROJECT_DOCUMENTATION.md#ai-rules)).

## Discriminatory criteria (guardrail)

A company's criteria are checked live while typing and again on save and publish. `data/blocklist.yaml` blocks 채용절차법 제4조의3 (Fair Hiring Procedure Act, Art. 4-3) items (physical condition such as height, weight or appearance; origin region; marital status; wealth; family background) plus gender, age, religion, disability and health, and school prestige, each tagged with its law (남녀고용평등법 (Equal Employment Opportunity Act), 고령자고용법 (Age Discrimination in Employment Act), 고용정책기본법 (Framework Act on Employment Policy), 장애인차별금지법 (Disability Discrimination Act)). A blocked criterion shows the law that forbids it and is logged. Criteria the AI suggests from a JD go through the same check and are left out if blocked (D24).

Interview practice questions also pass `data/interview_blocklist.yaml`, which is written for question-style phrasing (marriage, children, dating, religion, age, appearance, origin, family, politics, health) (D21). Company-side recruiter verification questions (`ai/career/verification.py`) also run `clean_cv` and check generated questions/reasons/checkpoints against `data/blocklist.yaml`, `data/interview_blocklist.yaml`, `is_sensitive` (age/gender/military), URLs, and mask placeholders (D89).

## Laws

- 채용절차법 제4조의3 (disallowed criteria are blocked at input)
- 개인정보 보호법 제37조의2 (Personal Information Protection Act, Art. 37-2; consent and explanation for automated processing)
- AI 기본법 (Framework Act on Artificial Intelligence)

The `law_ref` values in the blocklists are an unverified reading of the law; their legal validity is still to be checked (Q14, PROJECT_DOCUMENTATION.md issue 21).

The product does not collect sensitive group attributes as fields; free text in a CV can still contain them; `clean_cv` cuts gender, age and military service from every model input, best effort (D115). A bias audit on synthetic labeled data is planned.
