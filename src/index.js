export {Config} from './settings/schema.js';
import {mount} from './platform/dsh.js';
export const inject=['tools'];
export const apply=(ctx,config={})=>mount(ctx,config);
export {routeRules} from './core/manifest.js';
export {loadRules} from './core/prompt-loader.js';
export {validatePlan} from './core/plan-validator.js';
