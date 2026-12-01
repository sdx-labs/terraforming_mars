import {createContext, useContext} from 'react';
export const ReferenceContext = createContext({topic: (_id: string) => {}, card: (_card: any) => {}, browse: () => {},
  isOpen:false,registerFocusFallback:(_callback:()=>void):(()=>void)=>()=>{}});
export const useReference = () => useContext(ReferenceContext);
