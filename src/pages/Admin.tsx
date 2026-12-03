
import Layout from '@/components/Layout';
import LogoManager from '@/components/LogoManager';

const Admin = () => {
  return (
    <Layout>
      <main className="min-h-[calc(100dvh-4rem)] w-full px-3 py-5 sm:px-5 sm:py-6 md:px-8 lg:px-10">
        <div className="mx-auto w-full max-w-none space-y-6">
          <header className="w-full rounded-2xl border border-border/60 bg-card px-4 py-5 shadow-sm sm:px-6 sm:py-6">
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              Admin Panel
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
              Manage site settings and configuration
            </p>
          </header>

          <section className="grid w-full grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2">
            <div className="w-full min-w-0">
              <LogoManager />
            </div>
          </section>
        </div>
      </main>
    </Layout>
  );
};

export default Admin;
