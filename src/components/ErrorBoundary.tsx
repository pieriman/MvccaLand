import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): State {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'Errore sconosciuto durante il rendering.';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('MVCCA Land ErrorBoundary caught an error:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetAndReload = () => {
    try {
      localStorage.removeItem('mvcca_garage_v1');
      localStorage.removeItem('mvcca_crystals_v1');
      localStorage.removeItem('mvcca_coins_v1');
      localStorage.removeItem('mvcca_rewards_v1');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          data-testid="app-error-boundary"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#FAF7F0] text-[#181818] p-6"
        >
          <div className="riso-box max-w-lg w-full p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-3">
              <span className="px-2.5 py-1 text-sm font-extrabold bg-[#181818] text-[#FAF7F0]">
                MVCCA
              </span>
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#FF48B0]">
                Ripristino Applicazione
              </span>
            </div>

            <h1 className="text-2xl font-extrabold leading-tight">
              Si è verificato un problema nel caricamento di MVCCA Land.
            </h1>

            <p className="text-sm font-medium opacity-85">
              Dettaglio tecnico:{' '}
              <span className="font-mono text-xs bg-[#181818]/10 px-1.5 py-0.5 break-all">
                {this.state.errorMessage || 'Errore inatteso'}
              </span>
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="riso-btn-pink px-4 py-2.5 text-xs font-extrabold"
              >
                Ricarica la Preview
              </button>
              <button
                type="button"
                onClick={this.handleResetAndReload}
                className="riso-btn px-4 py-2.5 text-xs font-extrabold"
              >
                Ripristina salvataggi e ricarica
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
