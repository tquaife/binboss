<objective>
Create a retro 8bit style arcade game, playable in a browser using HTML5. The theme of the game is that the player manages the crew of a bin lorry who has to collect the local garbage.
</objective>

<demo>
The first step is to create a demo.

The map should be a simple u-shaped street, with the entrance and exit and the bottom of the screen. The street has houses either side, with bins ready for collection.

The bin lorry starts at the entrance and drives forward automatically. The player can stop the bin lorry by pressing the sapce bar. Releasing it starts the lorry again. 

When the lorry is stopped the player can press a numeric key 1-4 to select a one of the refuse workers to exit the lorry and collect the neaest bin. Workers never go after the same bin: each worker goes for the nearest full bin that isn't already targetted by another worker. The bin collection itself happens automatically with the following steps: 

- step 1: the refuse worker walks to the bin and picks it up 
- step 2: takes it to the lorry and empties it into the lorry 
- step 3: returns the bin to its original location 
- step 4: finally returns to the lorry.

However, steps 2 and 4 can only complete if the lorry is stationary, other wise the refuse worker keeps following the lorry. The pace of the lorry is slightly faster than their walking speed.

</demo>
