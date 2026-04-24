import re


EXPLICIT_PAGE_REFERENCE_PATTERNS = (
    r"\bthis page\b",
    r"\bcurrent page\b",
    r"\bcurrent screen\b",
    r"\bthis screen\b",
    r"\bon the page\b",
    r"\bon this page\b",
    r"\bon the screen\b",
    r"\bon this screen\b",
    r"\bshown here\b",
    r"\bvisible here\b",
    r"\bfrom this page\b",
    r"\bfrom the page\b",
    r"\bbased on this page\b",
    r"\bbased on the page\b",
    r"\blook at the page\b",
    r"\blook at the screen\b",
    r"\bwhat(?:'s| is) on (?:this )?page\b",
    r"\bwhat(?:'s| is) on (?:this )?screen\b",
    r"\uc774 \ud398\uc774\uc9c0",
    r"\ud604\uc7ac \ud398\uc774\uc9c0",
    r"\uc9c0\uae08 \ud398\uc774\uc9c0",
    r"\uc774 \ud654\uba74",
    r"\ud604\uc7ac \ud654\uba74",
    r"\uc9c0\uae08 \ud654\uba74",
    r"\ud654\uba74\uc5d0",
    r"\ud398\uc774\uc9c0\uc5d0",
    r"\ubcf4\uc774\ub294",
    r"\uc5ec\uae30 \uc801\ud78c",
    r"\uc5ec\uae30 \uc368 \uc788\ub294",
    r"\uc774\uac70 \ubcf4\uace0",
    r"\ud654\uba74 \ubcf4\uace0",
    r"\ud398\uc774\uc9c0 \ubcf4\uace0",
)


def should_include_page_context_for_specialized_draft(message: str | None) -> bool:
    """
    Specialized draft flows bypass the agent's tool planner, so only forward the
    visible page content when the user explicitly refers to the current
    page/screen. This keeps incidental page text from polluting drafts.
    """
    if not message:
        return False

    normalized_message = message.casefold()
    return any(
        re.search(pattern, normalized_message, flags=re.IGNORECASE)
        for pattern in EXPLICIT_PAGE_REFERENCE_PATTERNS
    )
