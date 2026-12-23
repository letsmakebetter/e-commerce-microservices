import { FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { login, register } from '../../api/auth';
import { errorMessage } from '../../api/errors';

/** Only paths inside the store, never another site. */
const safePath = (path: string | null) => (path && /^\/[a-z]/i.test(path) ? path : '/');

const Login = ({ createAccount = false }: { createAccount?: boolean }) => {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const next = safePath(params.get('next'));

    const [form, setForm] = useState({ name: '', mobile: '', email: '', password: '' });
    const [error, setError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);

    const field = (name: keyof typeof form) => ({
        id: name,
        required: true,
        fullWidth: true,
        margin: 'normal' as const,
        value: form[name],
        onChange: (e: { target: { value: string } }) => setForm((current) => ({ ...current, [name]: e.target.value })),
    });

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setSending(true);
        setError(null);
        try {
            await (createAccount ? register(form) : login(form.email, form.password));
            navigate(next, { replace: true });
        } catch (err) {
            setError(errorMessage(err));
            setSending(false);
        }
    };

    return (
        <Box sx={{ p: 2, display: 'flex', justifyContent: 'center' }}>
            <Paper elevation={3} sx={{ p: 3, width: '100%', maxWidth: 420 }}>
                <Typography variant="h6" component="h1">{createAccount ? 'Create account' : 'Sign in'}</Typography>
                {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
                <form onSubmit={submit}>
                    {createAccount && (
                        <>
                            <TextField {...field('name')} label="Name" autoComplete="name" inputProps={{ minLength: 2, maxLength: 100 }} />
                            <TextField {...field('mobile')} label="Mobile" type="tel" autoComplete="tel" inputProps={{ minLength: 7, maxLength: 30 }} />
                        </>
                    )}
                    <TextField {...field('email')} label="E-mail" type="email" autoComplete="email" />
                    <TextField {...field('password')} label="Password" type="password" helperText="At least 8 characters"
                        autoComplete={createAccount ? 'new-password' : 'current-password'} inputProps={{ minLength: 8, maxLength: 72 }} />
                    <Button type="submit" variant="contained" fullWidth disabled={sending} sx={{ mt: 2 }}>
                        {createAccount ? 'Create account' : 'Sign in'}
                    </Button>
                </form>
                <Button fullWidth sx={{ mt: 1 }}
                    onClick={() => navigate(`${createAccount ? '/login' : '/register'}?next=${encodeURIComponent(next)}`)}>
                    {createAccount ? 'I already have an account' : 'I am new here'}
                </Button>
            </Paper>
        </Box>
    );
};

export default Login;
