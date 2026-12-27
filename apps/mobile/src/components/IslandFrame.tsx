/**
 * A page of the app's own, shown inside the app: an iframe in a browser, a
 * WebView on a phone.
 *
 * Both islands live in one, the Map tab's and the navigator's. The page is
 * handed over ONCE, as a string, and told things afterwards by message:
 * rebuilding it to move a dot would load a megabyte of island again.
 */

import React from 'react';
import { Platform } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { color } from '../theme/index.ts';

export interface IslandFrameHandle {
  send: (message: object) => void;
}

export interface IslandFrameProps {
  html: string;
  title: string;
  /** Whatever the page said, as it said it. The caller decides what counts. */
  onMessage: (raw: string) => void;
  handleRef: React.Ref<IslandFrameHandle>;
}

export function IslandFrame({ html, title, onMessage, handleRef }: IslandFrameProps) {
  const web = React.useRef<WebView>(null);
  const frame = React.useRef<HTMLIFrameElement | null>(null);

  React.useImperativeHandle(handleRef, () => ({
    send: (message) => {
      const payload = JSON.stringify(message);
      if (Platform.OS === 'web') {
        frame.current?.contentWindow?.postMessage(payload, '*');
        return;
      }
      web.current?.injectJavaScript(`window.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify(payload)}}));true;`);
    },
  }), []);

  React.useEffect(() => {
    // The test harness calls itself the web and has no window: see NavigationMap.
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    const listener = (event: MessageEvent) => {
      // Its own page only: the full-screen island is a second frame over this one.
      if (event.source !== frame.current?.contentWindow) return;
      if (typeof event.data === 'string') onMessage(event.data);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [onMessage]);

  /*
    A phone short of memory throws a page away while the app is out of sight,
    and what comes back is an empty rectangle with nothing left in it to say
    so. It is said here instead, in the page's own words for "I cannot draw".
  */
  const lost = (why: string) => () => onMessage(JSON.stringify({ type: 'error', why }));

  if (Platform.OS === 'web') {
    return React.createElement('iframe', {
      ref: frame, srcDoc: html, title, style: { border: 0, width: '100%', height: '100%' },
    });
  }
  return (
    // `<WebView<object>` - see WebTerrainMap.tsx: the library's default
    // type argument makes every prop `never`.
    <WebView<object>
      ref={web}
      originWhitelist={['*']}
      source={{ html }}
      onMessage={(event: WebViewMessageEvent) => onMessage(event.nativeEvent.data)}
      onError={lost('webview-error')}
      onRenderProcessGone={lost('webview-gone')}
      onContentProcessDidTerminate={lost('webview-gone')}
      style={{ backgroundColor: color.brand }}
      javaScriptEnabled
      domStorageEnabled={false}
      allowsInlineMediaPlayback
    />
  );
}
