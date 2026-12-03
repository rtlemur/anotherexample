(() => {
  if (!['anotherexample.com', 'www.anotherexample.com'].includes(window.location.hostname)) return;

  const measurementId = 'G-5SFR35J7ME';
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', measurementId);

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
  document.head.append(script);
})();
