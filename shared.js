// Shared navigation and footer for SDA Integrations
// basePath: '' when called from index.html (root), '../' when called from pages/*.html
function getNav(activePage, basePath) {
  basePath = basePath || '';
  const pages = [
    { href: 'cctv', label: 'CCTV', id: 'cctv' },
    { href: 'access-control', label: 'Access Control', id: 'access' },
    { href: 'structured-cabling', label: 'Structured Cabling', id: 'cabling' },
    { href: 'service-areas', label: 'Service Areas', id: 'areas' },
    { href: 'contact', label: 'Contact', id: 'contact' },
    { href: 'blog', label: 'Blog', id: 'blog', root: true },
  ];
  // Build correct relative hrefs depending on where the page lives
  const pagesPrefix = '/pages/'; // from site root, so it works on any page
  const homeHref = basePath === '' ? './' : '../';

  return `
  <nav>
    <a href="${homeHref}" class="nav-logo">
      <img src="${basePath}images/logo.png" alt="SDA Integrations" class="logo-img">
    </a>
    <div class="nav-links" id="navLinks">
      ${pages.map(p=>{
        const href = p.root ? basePath + p.href : pagesPrefix + p.href;
        return `<a href="${href}" class="${p.id===activePage?'active':''}">${p.label}</a>`;
      }).join('\n      ')}
      <a href="${pagesPrefix}contact" class="nav-cta">Free Quote</a>
    </div>
    <div class="nav-phone">
      <a href="tel:8182841945">📞 (818) 284-1945</a>
    </div>
    <div class="hamburger" onclick="toggleMenu()" aria-label="Menu">
      <span></span><span></span><span></span>
    </div>
  </nav>`;
}

function getFooter(basePath) {
  basePath = basePath || '';
  const pagesPrefix = '/pages/'; // from site root, so it works on any page

  return `
  <footer>
    <div class="footer-top">
      <div class="footer-brand">
        <img src="${basePath}images/logo.png" alt="SDA Integrations" class="logo-img" style="height:32px;margin-bottom:14px;">
        <p>Professional low-voltage systems integration in Los Angeles. CCTV, access control, and structured cabling for commercial and residential clients.</p>
        <div style="margin-top:16px;">
          <span class="footer-badge">🔒 Licensed · Insured · C-7 CSLB# 1158136</span>
        </div>
      </div>
      <div>
        <h4>Services</h4>
        <ul>
          <li><a href="${pagesPrefix}cctv">CCTV Installation</a></li>
          <li><a href="${pagesPrefix}access-control">Access Control</a></li>
          <li><a href="${pagesPrefix}structured-cabling">Structured Cabling</a></li>
          <li><a href="${pagesPrefix}structured-cabling">Wi-Fi Networks</a></li>
          <li><a href="${pagesPrefix}structured-cabling">Computer Networks</a></li>
          <li><a href="${basePath}blog">Blog</a></li>
        </ul>
      </div>
      <div>
        <h4>Areas</h4>
        <ul>
          <li><a href="${pagesPrefix}service-areas">Los Angeles</a></li>
          <li><a href="${pagesPrefix}service-areas">San Fernando Valley</a></li>
          <li><a href="${pagesPrefix}service-areas">Burbank &amp; Glendale</a></li>
          <li><a href="${pagesPrefix}service-areas">Pasadena</a></li>
          <li><a href="${pagesPrefix}service-areas">Orange County</a></li>
        </ul>
      </div>
      <div>
        <h4>Contact</h4>
        <ul>
          <li><a href="tel:8182841945">📞 (818) 284-1945</a></li>
          <li><a href="mailto:info@sdaintegrations.com">✉ info@sdaintegrations.com</a></li>
          <li><a href="${pagesPrefix}service-areas">📍 Valley Glen, CA 91401</a></li>
          <li><a href="${pagesPrefix}contact">Get Free Quote →</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <span>© 2026 SDA Integrations. All rights reserved.</span>
      <span>Valley Glen, CA · Serving Greater Los Angeles</span>
    </div>
  </footer>`;
}

function toggleMenu() {
  document.getElementById('navLinks').classList.toggle('open');
}

// Analytics: count taps on phone links (including nav/footer added by script)
document.addEventListener('click', function (e) {
  const link = e.target.closest('a[href^="tel:"]');
  if (link && typeof gtag === 'function') gtag('event', 'phone_click');
});
