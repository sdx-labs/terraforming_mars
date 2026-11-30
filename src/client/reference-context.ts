import {createContext, useContext} from 'react';
export const ReferenceContext = createContext({topic: (_id: string) => {}, card: (_card: any) => {}, browse: () => {}});
export const useReference = () => useContext(ReferenceContext);
