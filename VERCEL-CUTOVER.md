# HIY Ads Manager migration

The live domain stays on Netlify until the replacement has passed verification. The migration branch targets Vercel Pro or another team licensed for commercial use. Keep GitHub main on the previous version until Netlify automatic publishing has been stopped.

1. Confirm the commercial team and project hiy-ads-manager. If transferring teams, recheck all environment variables. Keep META_SYNC_ENABLED false during staging.
2. In Vercel production settings add SUPABASE_SECRET_KEY for project gaymobhfserwkrnllygt, META_ACCESS_TOKEN for the HIY reporting system user and META_APP_ACCESS_TOKEN for the Meta app. Use fresh credentials from the providers, never chat or source control. Keep CRON_SECRET and SYNC_DISPATCH_SECRET distinct.
3. Deploy this branch to the project's production URL. Check admin sign-in, client sign-in, account isolation, report dates, ad previews, password controls and branding. Do not dispatch manual sync while PUBLIC_APP_URL still points to Netlify.
4. Reconcile client-social Netlify Blobs with public.client_branding by workspace ID immediately before cutover. Aakash's colour was copied during preparation. Check for newer uploads and colour changes.
5. Add only ads.hiy.agency to Vercel. Set the ads CNAME in Hostinger to the target shown by Vercel. Record the previous target adsmanage.netlify.app. Verify HTTPS, SPA routes, login, and API responses on the custom domain.
6. Stop Netlify scheduling before enabling Vercel sync. Set META_SYNC_ENABLED to true and redeploy. Verify scheduled dispatch and completion in sync_logs. Check that PUBLIC_APP_URL is https://ads.hiy.agency.
7. Disconnect the Netlify Git build hook before merging this branch into main. Connect the GitHub repository to Vercel. Retain rollback capability until client acceptance, then retire the old deployment and revoke obsolete credentials.

For rollback, stop Vercel scheduling, restore the previous CNAME, restore Netlify scheduling and reconcile branding changes. Both hosts use the same Supabase project.

