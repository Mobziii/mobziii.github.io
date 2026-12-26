const failed = () => {
  const status = document.getElementById('status');
  if (status) status.textContent = 'Something went wrong. Please reload the page.';
};
addEventListener('error', failed, true);
addEventListener('unhandledrejection', failed);
