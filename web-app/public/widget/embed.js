(function() {
  // 1. Resolve configuration metadata
  const scriptTag = document.currentScript;
  if (!scriptTag) return;

  const hotelId = scriptTag.getAttribute('data-hotel-id');
  if (!hotelId) {
    console.error('[Radha AI Widget] Missing data-hotel-id attribute.');
    return;
  }

  const scriptSrc = scriptTag.src;
  const url = new URL(scriptSrc);
  const widgetDomain = url.origin;

  // 2. Create the iframe
  const iframe = document.createElement('iframe');
  iframe.src = `${widgetDomain}/widget?hotel_id=${hotelId}`;
  iframe.id = 'radha-ai-chat-widget';
  
  // Set styling for default minimized state (launcher orb)
  iframe.style.position = 'fixed';
  iframe.style.bottom = '20px';
  iframe.style.right = '20px';
  iframe.style.width = '80px';
  iframe.style.height = '80px';
  iframe.style.border = 'none';
  iframe.style.zIndex = '999999';
  iframe.style.background = 'transparent';
  iframe.style.colorScheme = 'none';

  document.body.appendChild(iframe);

  // 3. Listen to messages from the widget page inside the iframe to resize
  window.addEventListener('message', (event) => {
    if (event.origin !== widgetDomain) return;

    if (event.data === 'radha-widget-open') {
      iframe.style.width = '420px';
      iframe.style.height = '600px';
    } else if (event.data === 'radha-widget-close') {
      iframe.style.width = '80px';
      iframe.style.height = '80px';
    }
  });
})();
