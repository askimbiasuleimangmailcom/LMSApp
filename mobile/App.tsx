import { StatusBar } from 'expo-status-bar';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError, apiRequest } from './src/api';
import LearningHub from './src/LearningHub';
import { clearOfflineContent, OFFLINE_WINDOW_MS } from './src/offlineStore';
import type { AuthUser } from './src/types';

type AuthResult = {
  token?: string;
  user?: AuthUser;
  challengeToken?: string;
  requiresTwoFactor?: boolean;
  requiresTwoFactorSetup?: boolean;
  methods?: string[];
};

type TwoFactorChallenge = {
  challengeToken: string;
  methods: string[];
  purpose: 'login' | 'setup';
};

type TwoFactorSetupResult = {
  challengeToken?: string;
  methods?: string[];
  requiresTwoFactor?: boolean;
  qrCodeDataUrl?: string;
  message?: string;
};

const TOKEN_KEY = 'lms_token';
const CACHED_USER_KEY = 'lms_cached_user';
const LAST_VERIFIED_KEY = 'lms_last_session_verification';
const brand = '#3157d5';

const errorMessage = (error: unknown, fallback: string) => (
  error instanceof Error ? error.message : fallback
);

export default function App() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [savedToken, setSavedToken] = useState('');
  const [offlineSession, setOfflineSession] = useState(false);
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [challengeMethod, setChallengeMethod] = useState('totp');
  const [setupStarted, setSetupStarted] = useState(false);
  const [setupQr, setSetupQr] = useState('');
  const [emailSent, setEmailSent] = useState(false);
  const [emailMode, setEmailMode] = useState(false);
  const [emailChallengeToken, setEmailChallengeToken] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadSession = async (token: string) => {
    const response = await apiRequest<{ user: AuthUser }>('/auth/me', { token });
    await SecureStore.setItemAsync(CACHED_USER_KEY, JSON.stringify(response.user));
    await SecureStore.setItemAsync(LAST_VERIFIED_KEY, String(Date.now()));
    setUser(response.user);
    setSavedToken(token);
    setOfflineSession(false);
    setError('');
  };

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      let token = '';
      try {
        token = await SecureStore.getItemAsync(TOKEN_KEY) || '';
        if (!token) return;
        if (active) setSavedToken(token);
        await loadSession(token);
      } catch (requestError) {
        if (!active) return;
        if (requestError instanceof ApiError && requestError.status === 401) {
          const cachedUserText = await SecureStore.getItemAsync(CACHED_USER_KEY);
          if (cachedUserText) {
            try {
              const cachedUser = JSON.parse(cachedUserText) as AuthUser;
              await clearOfflineContent(cachedUser._id);
            } catch (storageError) {
              setError(errorMessage(storageError, 'Unable to clear offline content for this signed-out account.'));
            }
          }
          await SecureStore.deleteItemAsync(TOKEN_KEY);
          await SecureStore.deleteItemAsync(CACHED_USER_KEY);
          await SecureStore.deleteItemAsync(LAST_VERIFIED_KEY);
          setSavedToken('');
        } else {
          const [cachedUserText, lastVerifiedText] = await Promise.all([
            SecureStore.getItemAsync(CACHED_USER_KEY),
            SecureStore.getItemAsync(LAST_VERIFIED_KEY),
          ]);
          let cachedUser: AuthUser | null = null;
          try {
            const parsed = cachedUserText ? JSON.parse(cachedUserText) as AuthUser : null;
            if (
              parsed &&
              typeof parsed._id === 'string' &&
              typeof parsed.name === 'string' &&
              typeof parsed.email === 'string' &&
              ['student', 'instructor', 'admin', 'superadmin'].includes(parsed.role)
            ) cachedUser = parsed;
          } catch {
            cachedUser = null;
          }
          const lastVerifiedAt = Number(lastVerifiedText);
          if (
            token &&
            cachedUser &&
            Number.isFinite(lastVerifiedAt) &&
            lastVerifiedAt <= Date.now() &&
            Date.now() - lastVerifiedAt <= OFFLINE_WINDOW_MS
          ) {
            setUser(cachedUser);
            setSavedToken(token);
            setOfflineSession(true);
            setError('');
          } else {
            setError(errorMessage(requestError, 'Unable to verify the saved session.'));
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void restoreSession();
    return () => { active = false; };
  }, []);

  const establishSession = async (token: string) => {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    setSavedToken(token);
    setChallenge(null);
    setCode('');
    setEmailChallengeToken('');
    setEmailCode('');
    await loadSession(token);
  };

  const handleAuthResult = async (result: AuthResult) => {
    if (result.token) {
      await establishSession(result.token);
      return;
    }
    if (!result.challengeToken) {
      throw new Error('The LMS API did not return a sign-in token or verification challenge.');
    }
    const purpose = result.requiresTwoFactorSetup ? 'setup' : 'login';
    const methods = result.methods || [];
    setChallenge({ challengeToken: result.challengeToken, methods, purpose });
    setChallengeMethod(purpose === 'setup' ? 'totp' : methods[0] || 'totp');
    setSetupStarted(false);
    setSetupQr('');
    setEmailSent(false);
    setCode('');
    setError('');
  };

  const signIn = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest<AuthResult>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      await handleAuthResult(result);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to sign in.'));
    } finally {
      setBusy(false);
    }
  };

  const requestStudentEmailCode = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest<{ challengeToken: string; message: string }>('/auth/email-login', {
        method: 'POST',
        body: { email },
      });
      setEmailChallengeToken(result.challengeToken);
      setNotice(result.message);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to request an email sign-in code.'));
    } finally {
      setBusy(false);
    }
  };

  const verifyStudentEmailCode = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest<AuthResult>('/auth/email-login/verify', {
        method: 'POST',
        body: { challengeToken: emailChallengeToken, code: emailCode },
      });
      await handleAuthResult(result);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to verify the email sign-in code.'));
    } finally {
      setBusy(false);
    }
  };

  const startChallengeMethod = async () => {
    if (!challenge) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (challenge.purpose === 'setup') {
        const result = await apiRequest<TwoFactorSetupResult>('/auth/2fa/setup', {
          method: 'POST',
          body: { challengeToken: challenge.challengeToken, method: challengeMethod },
        });
        if (result.requiresTwoFactor && result.challengeToken) {
          const methods = result.methods || [];
          setChallenge({ challengeToken: result.challengeToken, methods, purpose: 'login' });
          setChallengeMethod(methods[0] || 'totp');
          setSetupStarted(false);
          setNotice(result.message || '');
          return;
        }
        setSetupStarted(true);
        setSetupQr(result.qrCodeDataUrl || '');
        setEmailSent(challengeMethod === 'email');
        setNotice(result.message || '');
      } else if (challengeMethod === 'email') {
        const result = await apiRequest<{ message: string }>('/auth/2fa/email-code', {
          method: 'POST',
          body: { challengeToken: challenge.challengeToken },
        });
        setEmailSent(true);
        setNotice(result.message);
      }
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to start two-factor verification.'));
    } finally {
      setBusy(false);
    }
  };

  const verifyChallenge = async () => {
    if (!challenge) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest<AuthResult>('/auth/2fa/verify', {
        method: 'POST',
        body: {
          challengeToken: challenge.challengeToken,
          method: challengeMethod,
          code,
        },
      });
      await handleAuthResult(result);
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to verify the two-factor code.'));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setUser(null);
    setSavedToken('');
    setOfflineSession(false);
    setChallenge(null);
    setEmailMode(false);
    setEmailChallengeToken('');
    setEmailCode('');
    setPassword('');
    setError('');
    setNotice('');
  };

  const button = (label: string, action: () => void, disabled = false, secondary = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={action}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondaryButton,
        (disabled || pressed) && styles.buttonDisabled,
      ]}
    >
      {busy && !secondary
        ? <ActivityIndicator color="#fff" />
        : <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text>}
    </Pressable>
  );

  if (user && !loading) {
    return (
      <>
        <StatusBar style="dark" />
        <LearningHub
          user={user}
          token={savedToken}
          offlineSession={offlineSession}
          onSignOut={() => { void signOut(); }}
          onUserRefresh={(updatedUser) => {
            setUser(updatedUser);
            setOfflineSession(false);
          }}
        />
      </>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.page}
    >
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.brandMark}><Text style={styles.brandMarkText}>L</Text></View>
        <Text style={styles.appName}>LMSApp</Text>
        <Text style={styles.subtitle}>Learn and grow, wherever you are.</Text>

        {loading ? (
          <View style={styles.card}>
            <ActivityIndicator color={brand} />
            <Text style={styles.muted}>Checking your saved session…</Text>
          </View>
        ) : challenge ? (
          <View style={styles.card}>
            <Text style={styles.eyebrow}>ACCOUNT SECURITY</Text>
            <Text style={styles.heading}>
              {challenge.purpose === 'setup' ? 'Set up two-factor security' : 'Verify it’s you'}
            </Text>
            <Text style={styles.body}>
              {challenge.purpose === 'setup'
                ? 'Staff accounts must enable an authenticator app or email verification before continuing.'
                : 'Enter a current code to complete sign-in.'}
            </Text>
            {challenge.purpose === 'setup' ? (
              <>
                <Text style={styles.label}>Verification method</Text>
                <View style={styles.methodRow}>
                  {(['totp', 'email'] as const).map((method) => (
                    <Pressable
                      key={method}
                      onPress={() => {
                        setChallengeMethod(method);
                        setSetupStarted(false);
                        setSetupQr('');
                        setEmailSent(false);
                        setCode('');
                      }}
                      style={[styles.methodButton, challengeMethod === method && styles.methodButtonActive]}
                    >
                      <Text style={[styles.methodText, challengeMethod === method && styles.methodTextActive]}>
                        {method === 'totp' ? 'Authenticator' : 'Email'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {!setupStarted && button(
                  challengeMethod === 'totp' ? 'Set up authenticator' : 'Send setup code',
                  () => { void startChallengeMethod(); },
                  busy,
                )}
                {setupQr ? <Image source={{ uri: setupQr }} style={styles.qrCode} /> : null}
                {setupStarted && challengeMethod === 'totp' ? (
                  <Text style={styles.muted}>Scan the QR code with an authenticator app, then enter its six-digit code.</Text>
                ) : null}
              </>
            ) : (
              <>
                <Text style={styles.label}>Verification method</Text>
                <View style={styles.methodRow}>
                  {challenge.methods.map((method) => (
                    <Pressable
                      key={method}
                      onPress={() => {
                        setChallengeMethod(method);
                        setEmailSent(false);
                        setCode('');
                        setError('');
                      }}
                      style={[styles.methodButton, challengeMethod === method && styles.methodButtonActive]}
                    >
                      <Text style={[styles.methodText, challengeMethod === method && styles.methodTextActive]}>
                        {method === 'totp' ? 'Authenticator' : 'Email'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {challengeMethod === 'email' && !emailSent
                  ? button('Send verification code', () => { void startChallengeMethod(); }, busy)
                  : null}
              </>
            )}
            {(challenge.purpose === 'setup' && setupStarted) ||
              (challenge.purpose === 'login' && (challengeMethod === 'totp' || emailSent)) ? (
                <>
                  <Text style={styles.label}>Six-digit code</Text>
                  <TextInput
                    autoComplete="one-time-code"
                    keyboardType="number-pad"
                    maxLength={6}
                    onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    style={styles.input}
                    value={code}
                  />
                  {button('Verify and continue', () => { void verifyChallenge(); }, busy || code.length !== 6)}
                </>
              ) : null}
            {button('Back to sign in', () => {
              setChallenge(null);
              setError('');
              setNotice('');
            }, busy, true)}
          </View>
        ) : savedToken ? (
          <View style={styles.card}>
            <Text style={styles.heading}>Session needs a connection</Text>
            <Text style={styles.body}>{error || 'Connect to the LMS API to verify your saved session.'}</Text>
            {button('Retry', () => {
              setBusy(true);
              setError('');
              void loadSession(savedToken)
                .catch((requestError) => setError(errorMessage(requestError, 'Unable to verify the saved session.')))
                .finally(() => setBusy(false));
            }, busy)}
            {button('Sign out', () => { void signOut(); }, busy, true)}
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.eyebrow}>YOUR LEARNING SPACE</Text>
            <Text style={styles.heading}>{emailMode ? 'Sign in with email' : 'Welcome back'}</Text>
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
            <Text style={styles.label}>Email</Text>
            <TextInput
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              onChangeText={setEmail}
              placeholder="you@example.com"
              style={styles.input}
              value={email}
            />
            {emailMode ? (
              emailChallengeToken ? (
                <>
                  <Text style={styles.label}>Six-digit email code</Text>
                  <TextInput
                    autoComplete="one-time-code"
                    keyboardType="number-pad"
                    maxLength={6}
                    onChangeText={(value) => setEmailCode(value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    style={styles.input}
                    value={emailCode}
                  />
                  {button('Verify email code', () => { void verifyStudentEmailCode(); }, busy || emailCode.length !== 6)}
                  {button('Request a new code', () => {
                    setEmailChallengeToken('');
                    setEmailCode('');
                    void requestStudentEmailCode();
                  }, busy, true)}
                </>
              ) : (
                button('Send student sign-in code', () => { void requestStudentEmailCode(); }, busy || !email.trim())
              )
            ) : (
              <>
                <Text style={styles.label}>Password</Text>
                <TextInput
                  autoCapitalize="none"
                  autoComplete="current-password"
                  onChangeText={setPassword}
                  placeholder="Your password"
                  secureTextEntry
                  style={styles.input}
                  value={password}
                />
                {button('Sign in', () => { void signIn(); }, busy || !email.trim() || !password)}
              </>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setEmailMode(!emailMode);
                setEmailChallengeToken('');
                setEmailCode('');
                setError('');
                setNotice('');
              }}
              style={styles.linkButton}
            >
              <Text style={styles.linkText}>
                {emailMode ? 'Use your password instead' : 'Student? Sign in with an email code'}
              </Text>
            </Pressable>
          </View>
        )}
        {error && (user || challenge) ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {notice && (user || challenge) ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
        <Text style={styles.footer}>A secure mobile experience for students and staff.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f4f6fb' },
  scrollContent: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: 52, paddingBottom: 36 },
  brandMark: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', width: 54, height: 54, borderRadius: 18, backgroundColor: brand },
  brandMarkText: { color: '#fff', fontSize: 28, fontWeight: '800' },
  appName: { marginTop: 12, color: '#172554', fontSize: 26, fontWeight: '800', textAlign: 'center' },
  subtitle: { marginTop: 4, marginBottom: 26, color: '#667085', fontSize: 14, textAlign: 'center' },
  card: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 22, borderRadius: 18, backgroundColor: '#fff', gap: 12, shadowColor: '#101828', shadowOpacity: 0.07, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 2 },
  eyebrow: { color: brand, fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  heading: { color: '#101828', fontSize: 23, fontWeight: '700' },
  body: { color: '#475467', fontSize: 14, lineHeight: 21 },
  muted: { color: '#667085', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  label: { marginBottom: -6, color: '#344054', fontSize: 13, fontWeight: '700' },
  input: { minHeight: 48, paddingHorizontal: 13, borderWidth: 1, borderColor: '#d0d5dd', borderRadius: 10, backgroundColor: '#fff', color: '#101828', fontSize: 15 },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 10, backgroundColor: brand },
  buttonDisabled: { opacity: 0.62 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  secondaryButton: { borderWidth: 1, borderColor: '#d0d5dd', backgroundColor: '#fff' },
  secondaryButtonText: { color: '#344054' },
  linkButton: { alignSelf: 'center', padding: 8 },
  linkText: { color: brand, fontSize: 13, fontWeight: '700' },
  error: { color: '#b42318', fontSize: 13, lineHeight: 19 },
  notice: { color: '#027a48', fontSize: 13, lineHeight: 19 },
  roleBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, backgroundColor: '#eef4ff' },
  roleText: { color: brand, fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodButton: { flex: 1, alignItems: 'center', padding: 11, borderWidth: 1, borderColor: '#d0d5dd', borderRadius: 10 },
  methodButtonActive: { borderColor: brand, backgroundColor: '#eef4ff' },
  methodText: { color: '#475467', fontSize: 13, fontWeight: '600' },
  methodTextActive: { color: brand },
  qrCode: { width: 190, height: 190, alignSelf: 'center', marginVertical: 4 },
  footer: { marginTop: 24, color: '#98a2b3', fontSize: 12, textAlign: 'center' },
});
