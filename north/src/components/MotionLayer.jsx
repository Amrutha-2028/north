import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/*
  Site-wide motion, mounted once in App:
  - a gold scroll-progress bar under the navbar
  - cards and panels rise in as they scroll into view (staggered)
*/

const REVEAL_SELECTOR = [
  ".feature-card",
  ".sch-card",
  ".course-card",
  ".me-card",
  ".mistake-card",
  ".ap-info-card",
  ".ap-category",
  ".timeline-column",
  ".recommendation-card",
  ".comparison-card",
  ".requirement-card",
  ".career-track",
  ".tp-principle-card",
  ".tp-plan-card",
  ".tp-advice-card",
  ".tp-review-step",
  ".tp-merit-step",
  ".op-principle-item",
  ".op-comparison-panel",
  ".op-break-step",
  ".op-break-mini-card",
  ".gpa-year",
  ".gpa-info-card",
  ".priority-section",
  ".todo-section",
  ".rm-form-section",
].join(",");

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function MotionLayer() {
  const { pathname } = useLocation();
  const barRef = useRef(null);

  // Scroll progress bar.
  useEffect(() => {
    const root = document.documentElement;
    const onScroll = () => {
      const max = root.scrollHeight - window.innerHeight;
      if (barRef.current) barRef.current.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Rise-in for cards, re-run on each page.
  useEffect(() => {
    if (prefersReducedMotion() || !("IntersectionObserver" in window)) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -6% 0px" }
    );

    const timer = window.setTimeout(() => {
      document.querySelectorAll(REVEAL_SELECTOR).forEach((element) => {
        if (element.hasAttribute("data-reveal")) return;
        const rect = element.getBoundingClientRect();
        // Things already on screen stay put; only content below the fold animates.
        if (rect.top < window.innerHeight * 0.92) return;
        const siblings = element.parentElement ? [...element.parentElement.children] : [element];
        element.style.setProperty("--i", String(siblings.indexOf(element) % 6));
        element.setAttribute("data-reveal", "");
        observer.observe(element);
      });
    }, 60);

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.querySelectorAll("[data-reveal]:not(.in)").forEach((element) => element.classList.add("in"));
    };
  }, [pathname]);

  return (
    <div className="scroll-progress" aria-hidden="true">
      <span ref={barRef} />
    </div>
  );
}

export default MotionLayer;
