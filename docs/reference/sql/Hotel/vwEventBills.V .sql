CREATE VIEW dbo.vwEventBills
AS
SELECT     EventNo, BDate, FDate, GtyPax, Rate, Juices, Flower, SoftDrink, Music, StagDecor, FerryLight, Tent, Carpet, Audio, Transport, Rental, Service, CRoom, 
                      Discount, Grand, Advance, Balance
FROM         dbo.EventBill

