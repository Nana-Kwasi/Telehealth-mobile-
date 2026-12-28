import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppNavigator from './src/navigation/AppNavigator';
import ScreenGuard from './src/components/ScreenGuard';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <ScreenGuard name="app"><AppNavigator /></ScreenGuard>
    </SafeAreaProvider>
  );
}
