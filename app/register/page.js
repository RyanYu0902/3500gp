import AuthPage from '../../components/AuthPage.js';
export default async function Register({ searchParams }) { return <AuthPage mode="register" message={(await searchParams).message}/>; }
