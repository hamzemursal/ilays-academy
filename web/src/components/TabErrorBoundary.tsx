import React, { Component, ErrorInfo, ReactNode } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
  tabName?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class TabErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("TabErrorBoundary caught an error:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-3xl border border-rose-200 bg-rose-50/50 p-6 sm:p-8 text-center my-6">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-100 text-rose-600 mb-3">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Khalad ayaa ka dhacay qeybta {this.props.tabName || "Dashboard-ka"}
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Waxaa dhacay khalad xagga xogta ah. Fadlan guji batoonka hoose si aad mar kale u tijaabiso ama bogga u cusboonaysiiso.
          </p>
          {this.state.error && (
            <div className="mt-3 inline-block max-w-lg rounded-xl bg-white border border-rose-200/80 px-3.5 py-2 font-mono text-[11px] text-rose-700 shadow-2xs">
              {this.state.error.message}
            </div>
          )}
          <div className="mt-4">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, error: null })}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-semibold text-white shadow-xs transition cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Isku day mar kale (Retry)
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

