import AuthPage from '../../components/AuthPage.js';
export default async function Login({ searchParams }) { return <AuthPage mode="login" message={(await searchParams).message}/>; }
