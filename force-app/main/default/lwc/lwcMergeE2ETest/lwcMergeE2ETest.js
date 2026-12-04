import { LightningElement } from 'lwc';

export default class LwcMergeE2ETest extends LightningElement {
    message = 'Welcome to LWC Merge Demo';

    handleSourceGreeting() {
        this.message = 'Hi from Source Org!';
    }

    handleSelectedGreeting() {
        this.message = 'You have selected Source!';
    }

    handleReset() {
        this.message = 'Welcome to LWC Merge Demo';
    }
}