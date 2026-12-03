export function expandStructuralInventory(element) {
    const btn = [
        ...element.shadowRoot.querySelectorAll('lightning-button')
    ].find((node) => node.label && node.label.includes('Show structure'));
    expect(btn).toBeTruthy();
    btn.click();
}

export function expandMergedMethodPreview(element) {
    const btn = [
        ...element.shadowRoot.querySelectorAll('lightning-button')
    ].find((node) => node.label === 'Show merged method preview');
    if (btn) {
        btn.click();
    }
}