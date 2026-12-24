import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { authApi } from '../api/endpoints';
import { ApiError, errorMessage } from '../api/http';
import styles from './Auth.module.css';
import { AuthLayout, Field } from './AuthLayout';
import { useAuth } from './AuthProvider';
import { safeNextPath } from './RequireAuth';

export function LoginPage() {
  const { auth, signIn } = useAuth();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useMutation({ mutationFn: authApi.login, onSuccess: signIn });
  const next = safeNextPath(params.get('next'));

  if (auth.status === 'signedIn') return <Navigate to={next} replace />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    login.mutate({ email: email.trim(), password });
  };
  const failure =
    login.error instanceof ApiError && login.error.status === 401 ? 'Wrong email or password.' : login.error && errorMessage(login.error);

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your boards.">
      <form className={styles.form} onSubmit={submit}>
        <Field id="email" label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
        <Field id="password" label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
        {failure && (
          <p className="alert" role="alert">
            {failure}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-block" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className={styles.switch}>
        New to Mirro? <Link to={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link>
      </p>
    </AuthLayout>
  );
}
