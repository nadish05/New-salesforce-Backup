import { LightningElement } from 'lwc';

export default class LwcMergeE2ETest extends LightningElement {
    count = 0;
    message = 'Welcome';

    handleGreeting() {
        this.message = 'Hello User';
    }

    handleIncrement() {
        this.count += 5;
    }

    handleReset() {
        this.count = 0;
        this.message = 'Welcome';
    }
}