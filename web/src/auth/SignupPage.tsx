import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { authApi } from '../api/endpoints';
import { ApiError, errorMessage } from '../api/http';
import styles from './Auth.module.css';
import { AuthLayout, Field } from './AuthLayout';
import { useAuth } from './AuthProvider';
import { safeNextPath } from './RequireAuth';

const MIN_PASSWORD = 8;

export function SignupPage() {
  const { auth, signIn } = useAuth();
  const [params] = useSearchParams();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const signup = useMutation({ mutationFn: authApi.signup, onSuccess: signIn });
  const next = safeNextPath(params.get('next'));

  if (auth.status === 'signedIn') return <Navigate to={next} replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    signup.mutate({ name: name.trim(), email: email.trim(), password });
  };
  const failure =
    signup.error instanceof ApiError && signup.error.status === 409
      ? 'An account with this email already exists.'
      : signup.error && errorMessage(signup.error);

  return (
    <AuthLayout title="Create your account" subtitle="Start a board and invite your team.">
      <form className={styles.form} onSubmit={submit}>
        <Field id="name" label="Name" value={name} onChange={setName} autoComplete="name" />
        <Field id="email" label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        <Field
          id="password"
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          hint={`At least ${MIN_PASSWORD} characters.`}
        />
        {failure && (
          <p className="alert" role="alert">
            {failure}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={signup.isPending}>
          {signup.isPending ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className={styles.switch}>
        Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
      </p>
    </AuthLayout>
  );
}
