
CREATE PROCEDURE [dbo].[UpdateTableAndKot]
	@TableNo varchar(100), 
	@ResId int
AS
BEGIN
	
	Update KotMain Set Status='True' Where KotID IN (select KotID from KotMain Where ResId=@ResId AND Status='False' AND TableNo =@TableNo);
    Update TableNo Set Status='False' where TableNo=@TableNo AND ResId=@ResId;
END


