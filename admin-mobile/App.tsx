import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';

import { getPortalOrigin, navigationTarget } from './src/portal';

const origin = getPortalOrigin(process.env.EXPO_PUBLIC_ADMIN_URL);

export default function App() {
  const webView = useRef<WebView<object>>(null);
  const [canGoBack, setCanGoBack] = useState(false);

  const goBack = useCallback(() => {
    if (!canGoBack) return false;
    webView.current?.goBack();
    return true;
  }, [canGoBack]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => subscription.remove();
  }, [goBack]);

  const openExternal = (url: string) => {
    Linking.openURL(url).catch(() => Alert.alert('Unable to open link', 'Your device could not open this link.'));
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.toolbar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" disabled={!canGoBack} onPress={goBack}>
          <Text style={[styles.action, !canGoBack && styles.disabled]}>Back</Text>
        </Pressable>
        <Text style={styles.title}>Parcel Tracker Admin</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Reload page" onPress={() => webView.current?.reload()}>
          <Text style={styles.action}>Reload</Text>
        </Pressable>
      </View>
      {origin ? (
        <WebView<object>
          ref={webView}
          source={{ uri: `${origin}/admin-login.html` }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          mixedContentMode="never"
          onNavigationStateChange={(state) => setCanGoBack(state.canGoBack)}
          onShouldStartLoadWithRequest={(request) => {
            const target = navigationTarget(request.url, origin);
            if (target === 'external' && (Platform.OS === 'android' || request.isTopFrame)) openExternal(request.url);
            return target === 'portal';
          }}
          onOpenWindow={({ nativeEvent }) => {
            if (navigationTarget(nativeEvent.targetUrl, origin) === 'external') openExternal(nativeEvent.targetUrl);
          }}
          renderError={() => (
            <View style={styles.message}>
              <Text style={styles.messageTitle}>Unable to load the admin portal</Text>
              <Text>Check your connection and server address, then select Reload.</Text>
            </View>
          )}
        />
      ) : (
        <View style={styles.message}>
          <Text style={styles.messageTitle}>Admin server not configured</Text>
          <Text>Set EXPO_PUBLIC_ADMIN_URL to the HTTPS origin of your backend, then restart the app.</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  toolbar: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
  title: { fontSize: 16, fontWeight: '600', color: '#102a43' },
  action: { fontSize: 15, color: '#126b68' },
  disabled: { color: '#9ca3af' },
  message: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
  messageTitle: { fontSize: 18, fontWeight: '600', color: '#102a43' },
});
