'use client';
import {motion,useReducedMotion,useScroll,useTransform} from 'motion/react';
import type {ReactNode} from 'react';
import {useAccessibility} from './accessibility';
export function Reveal({children,className='',delay=0}:{children:ReactNode;className?:string;delay?:number}){const reduced=useReducedMotion();const {motionOff}=useAccessibility();const off=reduced||motionOff;return <motion.div className={className} initial={false} whileInView={{opacity:1,y:0}} transition={{duration:off?0:.65,delay:off?0:delay,ease:[.22,1,.36,1]}}>{children}</motion.div>}
export function PageTransition({children}:{children:ReactNode}){const reduced=useReducedMotion();const {motionOff}=useAccessibility();return <motion.div initial={false} animate={{opacity:1}} transition={{duration:reduced||motionOff?0:.3}}>{children}</motion.div>}
export function Aurora(){const {scrollY}=useScroll();const y=useTransform(scrollY,[0,800],[0,110]);const reduced=useReducedMotion();const {motionOff}=useAccessibility();return <motion.div className="parallax-aurora" aria-hidden="true" style={{y:reduced||motionOff?0:y}}><span/><span/></motion.div>}
