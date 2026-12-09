import vinext from 'vinext';
import {defineConfig} from 'vite';
import {cloudflare} from '@cloudflare/vite-plugin';
// Workers AI and Browser Run have no local emulation. Local dev stays fully local unless
// GAZERADAR_REMOTE_DEV=1 (requires `wrangler login`); AI and rendering then reach the real services.
export default defineConfig({plugins:[vinext(),cloudflare({configPath:'wrangler.json',viteEnvironment:{name:'rsc',childEnvironments:['ssr']},inspectorPort:false,remoteBindings:process.env.GAZERADAR_REMOTE_DEV==='1'})]});
