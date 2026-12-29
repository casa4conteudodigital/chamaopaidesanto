'use client';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import Link from 'next/link';
type User={name:string;email:string;role:string;admin?:boolean};
const Context=createContext<{user:User|null;ready:boolean}>({user:null,ready:false});
export function AuthProvider({children}:{children:ReactNode}){const [user,setUser]=useState<User|null>(null),[ready,setReady]=useState(false);useEffect(()=>{fetch('/api/auth/').then(r=>r.json()).then(d=>setUser(d.user)).catch(()=>{}).finally(()=>setReady(true));},[]);return <Context.Provider value={{user,ready}}>{children}</Context.Provider>}
export function useAuth(){return useContext(Context)}
export function loginUrl(){return '/login/?next='+encodeURIComponent(location.pathname+location.search)}
export function AccountLink(){const {user}=useAuth();return <Link className="account-link" href={user?'/conta/':'/login/'}>{user?'Minha conta':'Entrar'}</Link>}
export function ProtectedLink({href,children,...props}:React.AnchorHTMLAttributes<HTMLAnchorElement>){const [error,setError]=useState('');return <><a {...props} href="/login/" onClick={async e=>{e.preventDefault();try{const r=await fetch('/api/contact/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:href})});if(r.status===401){location.assign(loginUrl());return;}const d=await r.json();if(!r.ok)throw new Error();location.assign(d.url);}catch{setError('Não foi possível continuar. Tente novamente.');}}}>{children}</a>{error&&<p role="alert">{error}</p>}</>}
// A página "Minha conta" fica em ./account-page.tsx.
