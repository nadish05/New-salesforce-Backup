import { LightningElement } from 'lwc';

export default class LwcMergeE2ETest extends LightningElement {
    message = 'Welcome to LWC Merge Demo';

    

    handleDestinationGreeting() {
        this.message = 'Hi from Destination Org!';
    }

    

    handleSelectedGreeting() {
        this.message = 'You have selected Destination!';
    }handleSourceGreeting() {
        this.message = 'Hi from Source Org!';
    }

    handleReset() {
        this.message = 'Welcome to LWC Merge Demo';
    }
}