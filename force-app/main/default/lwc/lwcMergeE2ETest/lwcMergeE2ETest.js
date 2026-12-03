import { LightningElement } from 'lwc';

export default class LwcMergeE2ETest extends LightningElement {
    count = 0;
    message = 'Welcome';

    handleGreeting() {
        this.message = 'Hello from Source Org!';
    }

    handleIncrement() {
        this.count += 1;
    }

    handleReset() {
        this.count = 0;
        this.message = 'Welcome';
    }
}