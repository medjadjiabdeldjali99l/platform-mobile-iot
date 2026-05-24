import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '../components/Button';
import { Screen } from '../components/Screen';
import { formatApiError } from '../lib/api';
import { signIn, useSession } from '../lib/auth';
import { colors, radius, spacing, typography } from '../theme';
import type { ScreenProps } from '../navigation/types';

export function LoginScreen({ navigation }: ScreenProps<'Login'>) {
  const { session, loading } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-jump to Dashboard once a session exists (covers persisted sessions
  // and the moment signIn resolves).
  useEffect(() => {
    if (session) navigation.replace('Dashboard');
  }, [session, navigation]);

  const onSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signIn(email.trim(), password);
    } catch (e) {
      setError(formatApiError(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <View style={styles.brand}>
        <Text style={styles.dot} />
        <Text style={styles.brandText}>CADENCE</Text>
      </View>

      <Text style={styles.heading}>Sign in</Text>
      <Text style={styles.subheading}>
        Factory cadence monitoring console.
      </Text>

      <View style={styles.form}>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="admin@factory.com"
          editable={!busy}
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••••"
          editable={!busy}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          label={busy ? 'Signing in…' : 'Sign in'}
          onPress={onSignIn}
          size="lg"
          disabled={busy || !email || !password}
          loading={busy}
          style={styles.submit}
        />
      </View>

      <Text style={styles.footer}>v0.1</Text>
    </Screen>
  );
}

type FieldProps = React.ComponentProps<typeof TextInput> & { label: string };
function Field({ label, ...input }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label.toUpperCase()}</Text>
      <TextInput
        {...input}
        style={styles.input}
        placeholderTextColor={colors.textMuted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing['2xl'],
    marginBottom: spacing['3xl'],
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
    marginRight: spacing.md,
  },
  brandText: {
    fontFamily: typography.family.mono,
    color: colors.text,
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    letterSpacing: typography.letterSpacing.wider,
  },
  heading: {
    fontFamily: typography.family.sans,
    color: colors.text,
    fontSize: typography.size['2xl'],
    fontWeight: typography.weight.bold,
    letterSpacing: typography.letterSpacing.tight,
  },
  subheading: {
    fontFamily: typography.family.sans,
    color: colors.textSecondary,
    fontSize: typography.size.base,
    marginTop: spacing.sm,
    marginBottom: spacing['2xl'],
  },
  form: { gap: spacing.lg },
  field: { gap: spacing.sm },
  fieldLabel: {
    fontFamily: typography.family.sans,
    color: colors.textMuted,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    letterSpacing: typography.letterSpacing.wider,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.text,
    fontFamily: typography.family.sans,
    fontSize: typography.size.base,
  },
  error: {
    color: colors.anomaly,
    fontFamily: typography.family.sans,
    fontSize: typography.size.sm,
  },
  submit: { marginTop: spacing.sm },
  footer: {
    fontFamily: typography.family.mono,
    fontSize: typography.size.xs,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 'auto',
    paddingTop: spacing['2xl'],
    letterSpacing: typography.letterSpacing.wide,
  },
});
