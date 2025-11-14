import React from "react";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error("UI error:", error, info);
  }
  render() {
    if (this.state.hasError) {
      const onReset = this.props.onReset || (() => window.location.reload());
      const onLogout = this.props.onLogout || null;
      return (
        <div style={{ padding: 16 }}>
          <h3>Something went wrong</h3>
          <div style={{ opacity: 0.8, marginBottom: 12 }}>
            The UI hit an unexpected error. You can try to reload.
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="profile-pill" onClick={onReset}>Reload</button>
            {onLogout ? <button className="profile-pill" onClick={onLogout}>Logout</button> : null}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

