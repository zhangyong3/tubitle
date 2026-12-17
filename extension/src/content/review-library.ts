import { handleReviewSettings, isReviewLibrary } from "../shared/review-bridge";

if (window === window.top) {
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin || !isReviewLibrary(new URL(location.href))) return;
    handleReviewSettings(event.data, response => window.postMessage(response, location.origin));
  });
}
