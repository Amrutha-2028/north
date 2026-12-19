import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const normalize = (text) => text.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * After a search result opens a page, scroll to the section it came from and
 * briefly mark it, so the student lands on the answer, not the top of the page.
 */
function HeadingFocus() {
  const location = useLocation();
  const heading = location.state?.focusHeading;
  const at = location.state?.focusAt;

  useEffect(() => {
    if (!heading) return undefined;
    const target = normalize(heading);
    let tries = 0;
    let timer = 0;

    const find = () => {
      const match = [...document.querySelectorAll("#root h1, #root h2, #root h3, #root h4")].find(
        (el) => normalize(el.textContent) === target
      );
      if (match) {
        match.scrollIntoView({ block: "start" });
        match.classList.add("heading-flash");
        timer = window.setTimeout(() => match.classList.remove("heading-flash"), 1800);
      } else if (tries < 10) {
        tries += 1;
        timer = window.setTimeout(find, 120);
      }
    };

    timer = window.setTimeout(find, 80);
    return () => window.clearTimeout(timer);
  }, [heading, at]);

  return null;
}

export default HeadingFocus;
