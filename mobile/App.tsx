import React from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { RodiMobileAuthProvider, useRodiMobileAuth } from './src/auth/AuthContext';
import { LoginScreen } from './src/screens/LoginScreen';
import { RoleHomeScreen } from './src/screens/RoleHomeScreen';

function RootNavigator() {
  const { user, isLoading } = useRodiMobileAuth();

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#dc2626" />
      </View>
    );
  }

  return user ? <RoleHomeScreen /> : <LoginScreen />;
}

export default function App() {
  return (
    <RodiMobileAuthProvider>
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        <RootNavigator />
      </SafeAreaView>
    </RodiMobileAuthProvider>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#0b0f17',
  },
  center: {
    flex: 1,
    backgroundColor: '#0b0f17',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
