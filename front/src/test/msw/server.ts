import { setupServer } from 'msw/node';
import { handlers } from './handlers';

/** Servidor MSW de los tests unitarios: arranca, se resetea y se cierra en `test/setup.ts`. */
export const server = setupServer(...handlers);
