import "./PageHeader.css";

/**
 * Page title block: an asymmetric two-column header (title left, summary
 * right) closed by a 1px rule. `glyph` and `marquee` are accepted for older
 * callers but no longer drawn.
 */
// eslint-disable-next-line no-unused-vars
function PageHeader({ number, title, subtitle, children, glyph, marquee }) {
  return (
    <section className="page-header">
      <div className="page-header-content">
        <div className="page-header-main">
          {number && <p className="page-header-label">{number}</p>}
          <h1>{title}</h1>
        </div>
        {(subtitle || children) && (
          <div className="page-header-aside">
            {subtitle && <p className="page-header-subtitle">{subtitle}</p>}
            {children && <div className="page-header-actions">{children}</div>}
          </div>
        )}
      </div>
    </section>
  );
}

export default PageHeader;
