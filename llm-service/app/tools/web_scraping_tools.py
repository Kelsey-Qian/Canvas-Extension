from langchain_core.tools import tool
import httpx
from bs4 import BeautifulSoup
from typing import Optional


@tool
def scrape_webpage(url: str, extract_type: str = "text") -> str:
    """
    Scrape and extract content from a webpage URL.
    Use this tool when user asks to read, fetch, or get information from a specific webpage.

    Args:
        url: The full URL of the webpage to scrape (must include http:// or https://)
        extract_type: Type of content to extract - "text" (default), "links", or "images"

    Returns:
        Extracted content from the webpage as formatted string
    """
    try:
        # Validate URL
        if not url.startswith(("http://", "https://")):
            return f"Invalid URL: {url}. URL must start with http:// or https://"

        # Fetch webpage content
        with httpx.Client(timeout=15.0, follow_redirects=True) as client:
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            }
            response = client.get(url, headers=headers)
            response.raise_for_status()

        # Parse HTML
        soup = BeautifulSoup(response.content, "html.parser")

        # Remove script and style elements
        for script in soup(["script", "style", "nav", "footer"]):
            script.decompose()

        if extract_type == "text":
            # Extract main text content
            text_content = soup.get_text(separator="\n", strip=True)

            # Clean up excessive whitespace
            lines = [line.strip() for line in text_content.splitlines()]
            lines = [line for line in lines if line]
            cleaned_text = "\n".join(lines)

            # Limit to first 4000 characters to avoid overwhelming the LLM
            if len(cleaned_text) > 4000:
                cleaned_text = cleaned_text[:4000] + "\n\n[Content truncated - page is longer]"

            return f"Content from {url}:\n\n{cleaned_text}"

        elif extract_type == "links":
            # Extract all links
            links = []
            for a_tag in soup.find_all("a", href=True):
                link_text = a_tag.get_text(strip=True)
                link_url = a_tag["href"]

                # Make relative URLs absolute
                if link_url.startswith("/"):
                    from urllib.parse import urljoin
                    link_url = urljoin(url, link_url)

                if link_url.startswith("http"):
                    links.append(f"- {link_text}: {link_url}")

            if not links:
                return f"No links found on {url}"

            # Limit to first 50 links
            if len(links) > 50:
                links = links[:50]
                links.append("\n[More links available - truncated to 50]")

            return f"Links found on {url}:\n\n" + "\n".join(links)

        elif extract_type == "images":
            # Extract all images
            images = []
            for img_tag in soup.find_all("img"):
                img_src = img_tag.get("src", "")
                img_alt = img_tag.get("alt", "No alt text")

                # Make relative URLs absolute
                if img_src.startswith("/"):
                    from urllib.parse import urljoin
                    img_src = urljoin(url, img_src)

                if img_src:
                    images.append(f"- {img_alt}: {img_src}")

            if not images:
                return f"No images found on {url}"

            # Limit to first 30 images
            if len(images) > 30:
                images = images[:30]
                images.append("\n[More images available - truncated to 30]")

            return f"Images found on {url}:\n\n" + "\n".join(images)

        else:
            return f"Invalid extract_type: {extract_type}. Use 'text', 'links', or 'images'"

    except httpx.HTTPStatusError as e:
        return f"HTTP error accessing {url}: {e.response.status_code} {e.response.reason_phrase}"
    except httpx.TimeoutException:
        return f"Timeout error: {url} took too long to respond"
    except httpx.RequestError as e:
        return f"Request error accessing {url}: {str(e)}"
    except Exception as e:
        return f"Error scraping webpage: {str(e)}"


@tool
def extract_dom_element(url: str, selector: str, selector_type: str = "css") -> str:
    """
    Extract specific DOM elements from a webpage using CSS selectors or element IDs.
    Use this for targeted extraction of specific page sections.

    Args:
        url: The full URL of the webpage
        selector: CSS selector (e.g., "#main-content", ".article-body") or element ID
        selector_type: "css" for CSS selector (default) or "id" for element ID

    Returns:
        Extracted content of the matching elements
    """
    try:
        # Validate URL
        if not url.startswith(("http://", "https://")):
            return f"Invalid URL: {url}. URL must start with http:// or https://"

        # Fetch webpage content
        with httpx.Client(timeout=15.0, follow_redirects=True) as client:
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            }
            response = client.get(url, headers=headers)
            response.raise_for_status()

        # Parse HTML
        soup = BeautifulSoup(response.content, "html.parser")

        # Find elements based on selector type
        if selector_type == "id":
            elements = [soup.find(id=selector)]
        elif selector_type == "css":
            elements = soup.select(selector)
        else:
            return f"Invalid selector_type: {selector_type}. Use 'css' or 'id'"

        if not elements or elements[0] is None:
            return f"No elements found matching selector '{selector}' on {url}"

        # Extract text from matched elements
        results = []
        for element in elements[:5]:  # Limit to first 5 matches
            if element:
                # Remove script and style from this element
                for script in element(["script", "style"]):
                    script.decompose()

                text = element.get_text(separator="\n", strip=True)
                if text:
                    results.append(text)

        if not results:
            return f"Found elements matching '{selector}' but they contained no text"

        combined_text = "\n\n---\n\n".join(results)

        # Limit output size
        if len(combined_text) > 4000:
            combined_text = combined_text[:4000] + "\n\n[Content truncated]"

        return f"Content from {url} matching '{selector}':\n\n{combined_text}"

    except Exception as e:
        return f"Error extracting DOM element: {str(e)}"
