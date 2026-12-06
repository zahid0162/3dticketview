/**
 * StadiaCraft 3D — Lightweight Public Embed Wrapper SDK
 * Keeps all 3D engine & builder source private on your Cloudflare Pages host
 * while giving external developers clean JS methods over postMessage.
 */
(function (global) {
  'use strict';

  function resolveOrigin() {
    if (document.currentScript && document.currentScript.src) {
      try {
        return new URL(document.currentScript.src).origin;
      } catch (_) {}
    }
    return global.location.origin;
  }

  var DEFAULT_BASE_URL = resolveOrigin();

  function resolveElement(target) {
    if (typeof target === 'string') {
      var el = document.querySelector(target);
      if (!el) throw new Error('Stadium3D: container "' + target + '" not found.');
      return el;
    }
    if (target && target.nodeType === 1) return target;
    throw new Error('Stadium3D: invalid target container.');
  }

  function createBridgeIframe(container, baseUrl, mode, params) {
    var url = new URL(baseUrl);
    url.searchParams.set('embed', mode);
    if (params && params.stadiumId) url.searchParams.set('stadiumId', params.stadiumId);
    if (params && params.hideCheckout) url.searchParams.set('hideCheckout', '1');
    if (params && params.apiKey) url.searchParams.set('key', params.apiKey);

    var iframe = document.createElement('iframe');
    iframe.src = url.toString();
    iframe.allow = 'webgl';
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.minHeight = mode === 'admin' ? '640px' : '480px';
    iframe.style.border = '0';
    iframe.style.display = 'block';
    iframe.style.background = '#0B0F17';

    container.innerHTML = '';
    container.appendChild(iframe);
    return iframe;
  }

  var Stadium3DClient = {
    mountViewer: function (target, options) {
      options = options || {};
      var container = resolveElement(target);
      var baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, '');
      var iframe = createBridgeIframe(container, baseUrl, 'viewer', options);
      var targetOrigin = new URL(baseUrl).origin;
      var ready = false;
      var queue = [];
      var latestSeats = [];

      function post(msg) {
        if (!iframe.contentWindow) return;
        if (!ready) {
          queue.push(msg);
          return;
        }
        iframe.contentWindow.postMessage(msg, targetOrigin);
      }

      function onMessage(event) {
        if (event.source !== iframe.contentWindow) return;
        var data = event.data || {};
        if (data.type === 'STADIUM3D_READY') {
          ready = true;
          if (options.config) {
            iframe.contentWindow.postMessage(
              { type: 'STADIUM3D_SET_CONFIG', config: options.config },
              targetOrigin
            );
          }
          while (queue.length > 0) {
            iframe.contentWindow.postMessage(queue.shift(), targetOrigin);
          }
          if (typeof options.onReady === 'function') options.onReady();
        } else if (data.type === 'STADIUM3D_SEAT_SELECT') {
          latestSeats = data.seats || [];
          if (typeof options.onSeatSelect === 'function') options.onSeatSelect(latestSeats);
        } else if (data.type === 'STADIUM3D_BOOKING_COMPLETE') {
          if (typeof options.onBookingComplete === 'function') {
            options.onBookingComplete(data.summary, data.config);
          }
        }
      }

      global.addEventListener('message', onMessage);

      return {
        setConfig: function (config) {
          post({ type: 'STADIUM3D_SET_CONFIG', config: config });
        },
        focusSection: function (sectionId) {
          post({ type: 'STADIUM3D_FOCUS_SECTION', sectionId: sectionId });
        },
        setCameraPreset: function (preset) {
          post({ type: 'STADIUM3D_SET_CAMERA', preset: preset });
        },
        previewFromSeat: function (seat) {
          post({ type: 'STADIUM3D_PREVIEW_SEAT', seat: seat });
        },
        exitSeatView: function () {
          post({ type: 'STADIUM3D_EXIT_SEAT_VIEW' });
        },
        getSelectedSeats: function () {
          return latestSeats.slice();
        },
        destroy: function () {
          global.removeEventListener('message', onMessage);
          if (iframe.parentNode === container) container.removeChild(iframe);
        },
      };
    },

    mountAdmin: function (target, options) {
      options = options || {};
      var container = resolveElement(target);
      var baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, '');
      var iframe = createBridgeIframe(container, baseUrl, 'admin', options);
      var targetOrigin = new URL(baseUrl).origin;
      var ready = false;
      var queue = [];
      var latestConfig = options.config || null;

      function post(msg) {
        if (!iframe.contentWindow) return;
        if (!ready) {
          queue.push(msg);
          return;
        }
        iframe.contentWindow.postMessage(msg, targetOrigin);
      }

      function onMessage(event) {
        if (event.source !== iframe.contentWindow) return;
        var data = event.data || {};
        if (data.type === 'STADIUM3D_READY') {
          ready = true;
          if (options.config) {
            iframe.contentWindow.postMessage(
              { type: 'STADIUM3D_SET_CONFIG', config: options.config },
              targetOrigin
            );
          }
          while (queue.length > 0) {
            iframe.contentWindow.postMessage(queue.shift(), targetOrigin);
          }
          if (typeof options.onReady === 'function') options.onReady();
        } else if (data.type === 'STADIUM3D_CHANGE') {
          latestConfig = data.config;
          if (typeof options.onChange === 'function') options.onChange(data.config);
        } else if (data.type === 'STADIUM3D_SAVE') {
          latestConfig = data.config;
          if (typeof options.onSave === 'function') options.onSave(data.config);
        }
      }

      global.addEventListener('message', onMessage);

      return {
        getConfig: function () {
          return latestConfig;
        },
        setConfig: function (config) {
          latestConfig = config;
          post({ type: 'STADIUM3D_SET_CONFIG', config: config });
        },
        destroy: function () {
          global.removeEventListener('message', onMessage);
          if (iframe.parentNode === container) container.removeChild(iframe);
        },
      };
    },
  };

  global.Stadium3D = Stadium3DClient;
})(typeof window !== 'undefined' ? window : this);
