import {createArtaxBookingClient} from '../server/artax-booking.mjs';
console.log(JSON.stringify({paymentMethods:await createArtaxBookingClient().paymentMethods()}));
