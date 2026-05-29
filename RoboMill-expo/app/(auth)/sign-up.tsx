import { useSignUp } from '@clerk/clerk-expo';
import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Platform,
  Pressable, StyleSheet, Text, TextInput,
} from 'react-native';

export default function SignUp() {
  const { signUp, setActive, isLoaded } = useSignUp();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingVerification, setPendingVerification] = useState(false);

  async function onSignUp() {
    if (!isLoaded || loading) return;
    setLoading(true);
    try {
      await signUp.create({ emailAddress: email, password });
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setPendingVerification(true);
    } catch (e: any) {
      Alert.alert('Sign up failed', e.errors?.[0]?.message ?? 'Unknown error');
    } finally {
      setLoading(false);
    }
  }

  async function onVerify() {
    if (!isLoaded || loading) return;
    setLoading(true);
    try {
      const result = await signUp.attemptEmailAddressVerification({ code });
      if (result.status === 'complete') {
        await setActive({ session: result.createdSessionId });
        router.replace('/(editor)/');
      } else {
        Alert.alert('Verification failed', `Unexpected status: ${result.status}`);
      }
    } catch (e: any) {
      Alert.alert('Verification failed', e.errors?.[0]?.message ?? 'Unknown error');
    } finally {
      setLoading(false);
    }
  }

  if (pendingVerification) {
    return (
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Text style={styles.title}>Verify Email</Text>
        <Text style={styles.subtitle}>Check {email} for a verification code.</Text>
        <TextInput
          style={styles.input}
          placeholder="6-digit code"
          placeholderTextColor="#555"
          keyboardType="number-pad"
          value={code}
          onChangeText={setCode}
          accessibilityLabel="Verification code"
        />
        <Pressable
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={onVerify}
          disabled={loading}
        >
          <Text style={styles.buttonText}>{loading ? 'Verifying…' : 'Verify'}</Text>
        </Pressable>
        <Pressable onPress={() => { setPendingVerification(false); setCode(''); }}>
          <Text style={styles.link}>Wrong email? Start over</Text>
        </Pressable>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Text style={styles.title}>Create Account</Text>
      <TextInput
        style={styles.input}
        placeholder="Email"
        placeholderTextColor="#555"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        accessibilityLabel="Email address"
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        placeholderTextColor="#555"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
        accessibilityLabel="Password"
        returnKeyType="done"
        onSubmitEditing={onSignUp}
      />
      <Pressable
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={onSignUp}
        disabled={loading}
      >
        <Text style={styles.buttonText}>{loading ? 'Creating account…' : 'Sign Up'}</Text>
      </Pressable>
      <Link href="/(auth)/sign-in" asChild>
        <Pressable>
          <Text style={styles.link}>Already have an account? Sign in</Text>
        </Pressable>
      </Link>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#0a0a0a' },
  title: { fontSize: 32, fontWeight: '700', color: '#fff', textAlign: 'center', marginBottom: 16 },
  subtitle: { color: '#888', textAlign: 'center', marginBottom: 24, fontSize: 14 },
  input: {
    backgroundColor: '#1a1a1a', color: '#fff', padding: 14,
    borderRadius: 10, marginBottom: 12, fontSize: 16,
  },
  button: {
    backgroundColor: '#6366f1', padding: 16, borderRadius: 10,
    alignItems: 'center', marginTop: 8,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  link: { color: '#6366f1', textAlign: 'center', marginTop: 20, fontSize: 14 },
});
